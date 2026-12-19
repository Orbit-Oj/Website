// Orbit OJ in-browser C++17 toolchain. No submission, persistence or server compilation.
const ROOT = new URL('./vendor/oj-cpp/', import.meta.url);
const encoder = new TextEncoder();
const LIMIT = { source: 256 * 1024, input: 128 * 1024, output: 64 * 1024, diagnostics: 64 * 1024, wasm: 16 * 1024 * 1024, cases: 20, compileMs: 180000, compileIdleMs: 45000, runMs: 3000 };
const COMPILER_VERSION = '22.0.0-git20695-13';

const BITS = '#pragma once\n' + (
  'algorithm any array bitset cassert cctype cerrno cfenv cfloat charconv chrono cinttypes ' +
  'climits clocale cmath complex cstdarg cstddef cstdint cstdio cstdlib ' +
  'cstring ctime cwchar cwctype deque exception forward_list fstream functional iomanip ' +
  'ios iosfwd iostream istream iterator limits list locale map memory new numeric optional ' +
  'ostream queue random ratio regex scoped_allocator set sstream stack stdexcept streambuf ' +
  'string string_view system_error tuple type_traits typeindex typeinfo unordered_map ' +
  'unordered_set utility valarray variant vector'
).split(' ').map(name => '#include <' + name + '>\n').join('');

class OutputLimit extends Error {}

function capture(limit, hard) {
  let remaining = limit;
  let truncated = false;
  const slots = { stdout: [], stderr: [] };
  return {
    sink: channel => bytes => {
      if (!bytes?.byteLength) return;
      const count = Math.min(remaining, bytes.byteLength);
      if (count) slots[channel].push(bytes.slice(0, count));
      remaining -= count;
      if (count !== bytes.byteLength) {
        truncated = true;
        if (hard) throw new OutputLimit('输出超过 64 KiB，已停止。');
      }
    },
    text: channel => {
      const decoder = new TextDecoder();
      return slots[channel].map(bytes => decoder.decode(bytes, { stream: true })).join('') + decoder.decode();
    },
    wasTruncated: () => truncated
  };
}

function shortError(error) {
  return String(error?.message || error || '未知错误').slice(0, 500);
}

function mib(bytes) { return (bytes / (1024 * 1024)).toFixed(1); }

async function compileSource(source, onProgress) {
  onProgress('assets', '正在加载 C++17 编译器资源，资源解包后约 100 MiB…');
  let toolchain;
  try {
    toolchain = await import(new URL('clang-' + COMPILER_VERSION + '/bundle.js', ROOT));
  } catch (error) {
    throw new Error('无法加载本站 C++17 编译器文件。请刷新后重试；仍失败请换 Chrome 或 Edge。详情：' + shortError(error));
  }
  if (toolchain.version !== COMPILER_VERSION) throw new Error('本地编译器资源版本不匹配。请刷新页面后重试。');
  let progressAt = 0;
  try {
    // YoWASP accepts null to prepare its modules and standard library without running Clang.
    await toolchain.runClang(null, {}, {
      fetchProgress: ({ doneLength, totalLength }) => {
        const now = Date.now();
        if (totalLength && (now - progressAt > 500 || doneLength === totalLength)) {
          progressAt = now;
          const pct = Math.min(100, Math.floor(doneLength / totalLength * 100));
          onProgress('assets', pct === 100
            ? '编译器资源已收到，正在初始化 WebAssembly…'
            : '正在加载 C++17 编译器资源 '+pct+'%（解包后 '+mib(doneLength)+' / '+mib(totalLength)+' MiB）…');
        }
      }
    });
  } catch (error) {
    throw new Error('无法下载或初始化本站编译器资源。请保持页面前台、换稳定网络后重试。详情：' + shortError(error));
  }
  onProgress('compile', '正在本机编译 C++17…');
  const output = capture(LIMIT.diagnostics, false);
  let files;
  try {
    files = await toolchain.runClang([
      'clang++', '-std=c++17', '-O1', '-fno-exceptions', '-fno-color-diagnostics',
      '-ferror-limit=20', '-I.', '-Wl,--max-memory=134217728', 'main.cpp', '-o', 'main.wasm'
    ], {
      'main.cpp': source,
      bits: { 'stdc++.h': BITS }
    }, {
      stdout: output.sink('stdout'),
      stderr: output.sink('stderr')
    });
  } catch (error) {
    if (!(error instanceof toolchain.Exit)) {
      throw new Error('本地编译器无法完成运行：' + shortError(error));
    }
    return {
      stdout: output.text('stdout'),
      stderr: output.text('stderr') + (output.wasTruncated() ? '\n（编译诊断已截断）' : ''),
      exitCode: Number(error.code) || 1
    };
  }
  const wasm = files?.['main.wasm'];
  if (!(wasm instanceof Uint8Array)) throw new Error('编译器未生成可执行的 WebAssembly。');
  if (wasm.byteLength > LIMIT.wasm) throw new Error('编译产物超过 16 MiB，无法本地运行。');
  const executable = wasm.slice().buffer;
  return {
    stdout: output.text('stdout'),
    stderr: output.text('stderr') + (output.wasTruncated() ? '\n（编译诊断已截断）' : ''),
    exitCode: 0, executable
  };
}

async function executeCase(module, input) {
  const [{ default: WASI }, { File, OpenFile, ConsoleStdout }] = await Promise.all([
    import(new URL('wasi-0.4.2/wasi.js', ROOT)),
    import(new URL('wasi-0.4.2/fs_mem.js', ROOT))
  ]);
  const output = capture(LIMIT.output, true);
  const fds = [
    new OpenFile(new File(encoder.encode(input))),
    new ConsoleStdout(output.sink('stdout')),
    new ConsoleStdout(output.sink('stderr'))
  ];
  // Only in-memory stdio. No preopened directories, app files, inherited environment, network, or JS bridges.
  const wasi = new WASI(['main.wasm'], [], fds, { debug: false });
  let exitCode = null;
  let diagnostic = '';
  try {
    const allowed = wasi.wasiImport;
    const imports = WebAssembly.Module.imports(module);
    if (imports.some(item => item.module !== 'wasi_snapshot_preview1' || item.kind !== 'function' ||
            !Object.hasOwn(allowed, item.name) || typeof allowed[item.name] !== 'function')) {
      throw new Error('程序尝试使用不受支持的外部接口。');
    }
    const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: allowed });
    exitCode = wasi.start(instance);
    if (!Number.isInteger(exitCode)) exitCode = 0;
  } catch (error) {
    diagnostic = error instanceof OutputLimit ? error.message : '运行错误：' + shortError(error);
  }
  return {
    stdout: output.text('stdout'), stderr: output.text('stderr') + (diagnostic ? '\n' + diagnostic : ''),
    exitCode, timedOut: false
  };
}

function childWork(data, ms, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(import.meta.url, { type: 'module' });
    let settled = false;
    let idle, phase = data.role === 'compile' ? 'assets' : 'run';
    const timer = setTimeout(() => finish({ timeout: true, phase }), ms);
    function watchAssets() {
      clearTimeout(idle);
      if (data.role === 'compile' && phase === 'assets')
        idle = setTimeout(() => finish({ timeout: true, phase, idle: true }), LIMIT.compileIdleMs);
    }
    watchAssets();
    function finish(result, error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(idle);
      worker.terminate();
      if (error) reject(error);
      else resolve(result);
    }
    worker.onmessage = event => {
      const message = event.data;
      if (message.kind === 'status') {
        phase = message.phase;
        watchAssets();
        onProgress(phase, message.message);
      }
      else if (message.kind === 'done') finish(message.result);
      else if (message.kind === 'error') finish(null, new Error(message.message));
    };
    worker.onerror = event => {
      event.preventDefault();
      finish(null, new Error(event.message || '浏览器无法启动本地运行环境。'));
    };
    worker.onmessageerror = () => finish(null, new Error('本地运行结果无法读取。'));
    try { worker.postMessage(data); }
    catch (error) { finish(null, error); }
  });
}

function validate(detail) {
  if (typeof detail.source !== 'string' || !detail.source.trim()) throw new Error('请先填写 C++17 代码。');
  if (detail.source.length > LIMIT.source || encoder.encode(detail.source).byteLength > LIMIT.source) throw new Error('代码不能超过 256 KiB。');
  if (!Array.isArray(detail.cases) || detail.cases.length < 1 || detail.cases.length > LIMIT.cases) throw new Error('每次运行支持 1–20 组输入。');
  return detail.cases.map(item => {
    if (typeof item?.input !== 'string') throw new Error('测试输入必须是文本。');
    if (item.input.length > LIMIT.input || encoder.encode(item.input).byteLength > LIMIT.input) throw new Error('单组输入不能超过 128 KiB。');
    return item.input;
  });
}

async function runRequest(detail) {
  const id = detail.id;
  const progress = (phase, message) => self.postMessage({ id, type: 'progress', phase, message });
  const inputs = validate(detail);
  progress('assets', '正在启动 C++17 编译 Worker…');
  const built = await childWork({ role: 'compile', source: detail.source }, LIMIT.compileMs, progress);
  if (built.timeout) {
    if (built.phase === 'assets') throw new Error(built.idle
      ? '编译器资源加载或初始化超过 45 秒没有进展，已停止。请保持页面前台，换稳定网络或用电脑 Chrome / Edge 重试；不代表代码有误。'
      : '编译器资源准备超过 180 秒，已停止。请换稳定网络，或在电脑 Chrome / Edge 重试。');
    throw new Error('本机编译超过 180 秒，已停止。请先试最短的程序；若仍失败，建议换电脑 Chrome 或 Edge。');
  }
  const { executable, ...compile } = built;
  const results = [];
  if (compile.exitCode === 0) {
    progress('prepare', '编译完成，正在准备运行程序…');
    const module = await WebAssembly.compile(executable);
    for (let i = 0; i < inputs.length; i++) {
      progress('run', '正在运行 ' + (i + 1) + ' / ' + inputs.length + '…');
      const result = await childWork({ role: 'execute', module, input: inputs[i] }, LIMIT.runMs);
      results.push(result.timeout ? { stdout: '', stderr: '单组运行超过 3 秒，已停止。', exitCode: null, timedOut: true } : result);
    }
  }
  self.postMessage({ id, type: 'result', compile, results });
}

let busy = false;
self.onmessage = async ({ data }) => {
  if (!data || typeof data !== 'object') return;
  if (data.role) {
    try {
      if (data.role === 'compile') {
        const result = await compileSource(data.source, (phase, message) => self.postMessage({ kind: 'status', phase, message }));
        self.postMessage({ kind: 'done', result }, result.executable ? [result.executable] : []);
      } else if (data.role === 'execute') {
        self.postMessage({ kind: 'done', result: await executeCase(data.module, data.input) });
      }
    } catch (error) { self.postMessage({ kind: 'error', message: shortError(error) }); }
    return;
  }
  if (busy) {
    self.postMessage({ id: data.id, type: 'error', message: '本地编译器忙，请等待或停止这次运行。' });
    return;
  }
  busy = true;
  try { await runRequest(data); }
  catch (error) { self.postMessage({ id: data.id, type: 'error', message: shortError(error) }); }
  finally { busy = false; }
};

