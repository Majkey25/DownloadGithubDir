import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_FILES, MAX_TOTAL_BYTES } from '../assets/config.js';
import JSZip from '../assets/vendor/jszip-3.10.2.min.js';

// Drive the form with synthetic GitHub responses and the shipped ZIP implementation.
const controls = {};

function element() {
  return {
    value: '', dataset: {}, style: {},
    addEventListener(type, handler) { this[type] = handler; },
    appendChild() {},
    setAttribute() {}
  };
}

globalThis.document = {
  createElement: element,
  getElementById(id) {
    controls[id] ??= element();
    return controls[id];
  }
};
globalThis.JSZip = JSZip;
await import('../assets/app.js');

test.after(() => {
  delete globalThis.document;
  delete globalThis.JSZip;
  delete globalThis.saveAs;
});

const commit = 'a'.repeat(40);
const root = 'b'.repeat(40);
const directory = 'c'.repeat(40);
const api = 'https://api.github.com/repos/example/demo';
const raw = `https://raw.githubusercontent.com/example/demo/${commit}/src/`;
const binary = Uint8Array.from({ length: 65537 }, (_, i) => i % 256);
const files = [
  { path: 'a/b/čeština.bin', data: binary, sha: 'd'.repeat(40) },
  { path: 'a/c/empty', data: new Uint8Array(), sha: 'e'.repeat(40) },
  { path: 'copy/nested.bin', data: binary, sha: 'd'.repeat(40) },
  { path: 'empty', data: new Uint8Array(), sha: 'e'.repeat(40) },
  { path: 'other.bin', data: new Uint8Array(binary.length), sha: 'f'.repeat(40) }
];
const entries = files.map(({ path, data, sha }) => ({ type: 'blob', path, sha, size: data.length }));
const [original, empty, copy] = entries;

function submit() {
  return controls['download-form'].submit({ preventDefault() {} });
}

test.beforeEach(t => {
  controls.input.value = 'example/demo/src';
  controls.branch.value = 'main';
  globalThis.saveAs = t.mock.fn();
});

function commitResponse(sha, treeSha) {
  return [{ sha, commit: { tree: { sha: treeSha } } }];
}

function mockRepository(t, tree = entries) {
  const responses = new Map([
    [`${api}/commits?sha=main&per_page=1`, commitResponse(commit, root)],
    [`${api}/git/trees/${root}`, { truncated: false, tree: [{ path: 'src', type: 'tree', sha: directory }] }],
    [`${api}/git/trees/${directory}?recursive=1`, { truncated: false, tree }]
  ]);
  for (const { path, data, sha } of files) {
    responses.set(encodeURI(raw + path), data);
    responses.set(`${api}/git/blobs/${sha}`, data);
  }
  t.mock.method(globalThis, 'fetch', async url => {
    assert.ok(responses.has(url), url);
    const body = responses.get(url);
    if (typeof body === 'function') return Response.json(body());
    return body instanceof Uint8Array ? new Response(body) : Response.json(body);
  });
  return responses;
}

function addRevisionWithEmptyFile(responses) {
  const moved = '1'.repeat(40);
  const movedRoot = '2'.repeat(40);
  const movedDirectory = '3'.repeat(40);
  responses.set(`${api}/git/trees/${movedRoot}`, {
    truncated: false, tree: [{ path: 'src', type: 'tree', sha: movedDirectory }]
  });
  responses.set(`${api}/git/trees/${movedDirectory}?recursive=1`, { truncated: false, tree: [empty] });
  responses.set(`https://raw.githubusercontent.com/example/demo/${moved}/src/${empty.path}`, new Uint8Array());
  return commitResponse(moved, movedRoot);
}

test('a matching override pins a branch containing a slash once per download', async t => {
  controls.input.value = 'https://github.com/example/demo/tree/release/next/src';
  controls.branch.value = 'release/next';
  const responses = mockRepository(t, [original]);
  responses.set(`${api}/git/matching-refs/heads/release`, [{ ref: 'refs/heads/release/next' }]);
  responses.set(`${api}/git/matching-refs/tags/release`, [{ ref: 'refs/tags/release' }]);

  const moved = addRevisionWithEmptyFile(responses);
  let lookups = 0;
  responses.set(`${api}/commits?sha=refs%2Fheads%2Frelease%2Fnext&per_page=1`, () => {
    lookups += 1;
    return lookups === 1 ? commitResponse(commit, root) : moved;
  });

  for (const [i, file] of files.slice(0, 2).entries()) {
    await submit();
    assert.equal(controls['status-text'].textContent, 'ZIP downloaded');
    const [blob, name] = saveAs.mock.calls[i].arguments;
    const zip = await JSZip.loadAsync(blob, { checkCRC32: true });
    assert.equal(name, 'src.zip');
    assert.equal(lookups, i + 1);
    assert.deepEqual(Object.keys(zip.files), [file.path]);
    assert.deepEqual(await zip.file(file.path).async('uint8array'), file.data);
  }
});

test('a qualified tag selects its own files when a branch has the same name', async t => {
  const responses = mockRepository(t, [original]);
  responses.set(`${api}/git/matching-refs/heads/main`, [{ ref: 'refs/heads/main' }]);
  responses.set(`${api}/git/matching-refs/tags/main`, [{ ref: 'refs/tags/main' }]);
  responses.set(`${api}/commits?sha=refs%2Fheads%2Fmain&per_page=1`, commitResponse(commit, root));
  responses.set(`${api}/commits?sha=refs%2Ftags%2Fmain&per_page=1`, addRevisionWithEmptyFile(responses));

  for (const [ref, override, expected] of [
    ['main', '', original],
    ['refs/tags/main', '', empty],
    ['refs/tags/main', 'main', original],
    ['main', 'refs/tags/main', empty]
  ]) {
    controls.input.value = `https://github.com/example/demo/tree/${ref}/src`;
    controls.branch.value = override;
    await submit();
    assert.equal(controls['status-text'].textContent, 'ZIP downloaded');
    const [blob, name] = saveAs.mock.calls.at(-1).arguments;
    assert.equal(name, 'src.zip');
    const zip = await JSZip.loadAsync(blob, { checkCRC32: true });
    assert.deepEqual(Object.keys(zip.files), [expected.path]);
  }
});

test('a qualified branch containing a slash keeps the folder after the complete name', async t => {
  controls.input.value = 'https://github.com/example/demo/tree/refs/heads/release/next/src';
  controls.branch.value = 'refs/heads/release/next';
  const responses = mockRepository(t, [empty]);
  responses.set(`${api}/git/matching-refs/heads/release`, [{ ref: 'refs/heads/release/next' }]);
  responses.set(`${api}/commits?sha=refs%2Fheads%2Frelease%2Fnext&per_page=1`, commitResponse(commit, root));
  await submit();
  assert.equal(controls['status-text'].textContent, 'ZIP downloaded');
  assert.equal(saveAs.mock.calls[0].arguments[1], 'src.zip');
  assert.equal(fetch.mock.calls.filter(call => call.arguments[0].includes('/commits?')).length, 1);
});

test('a missing qualified tag does not fall back to a branch or commit', async t => {
  controls.input.value = 'https://github.com/example/demo/tree/refs/tags/main/src';
  controls.branch.value = '';
  const responses = mockRepository(t);
  responses.set(`${api}/git/matching-refs/tags/main`, [{ ref: 'refs/tags/mainline' }]);
  responses.set(`${api}/git/matching-refs/heads/main`, [{ ref: 'refs/heads/main' }]);
  t.mock.method(console, 'error', () => {});
  await submit();
  assert.match(controls['status-text'].textContent, /not found/);
  assert.equal(fetch.mock.calls.some(call => call.arguments[0].includes('/commits?')), false);
  assert.equal(saveAs.mock.callCount(), 0);
});

test('a shorter override keeps the folder selected by the full URL ref', async t => {
  controls.input.value = 'https://github.com/example/demo/tree/main/next/src';
  const responses = mockRepository(t, [empty]);
  responses.set(`${api}/git/matching-refs/heads/main`, [{ ref: 'refs/heads/main' }]);
  responses.set(`${api}/git/matching-refs/tags/main`, [{ ref: 'refs/tags/main/next' }]);
  responses.set(`${api}/commits?sha=refs%2Ftags%2Fmain%2Fnext&per_page=1`, commitResponse('1'.repeat(40), '2'.repeat(40)));
  await submit();
  assert.equal(controls['status-text'].textContent, 'ZIP downloaded');
  assert.equal(saveAs.mock.calls[0].arguments[1], 'src.zip');
});

test('a direct commit URL with the same override needs only one commit lookup', async t => {
  controls.input.value = `https://github.com/example/demo/tree/${commit}/src`;
  controls.branch.value = commit;
  const responses = mockRepository(t, [empty]);
  responses.set(`${api}/git/matching-refs/heads/${commit}`, []);
  responses.set(`${api}/git/matching-refs/tags/${commit}`, []);
  const lookup = `${api}/commits?sha=${commit}&per_page=1`;
  responses.set(lookup, commitResponse(commit, root));
  await submit();
  assert.equal(controls['status-text'].textContent, 'ZIP downloaded');
  assert.equal(fetch.mock.calls.filter(call => call.arguments[0] === lookup).length, 1);
});

test('default downloads pin one commit without a separate repository lookup', async t => {
  controls.branch.value = '';
  const responses = mockRepository(t, [original]);
  responses.set(api, { default_branch: 'main' });
  responses.set(`${api}/commits?per_page=1`, commitResponse(commit, root));
  await submit();
  assert.equal(controls['status-text'].textContent, 'ZIP downloaded');
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [
    `${api}/commits?per_page=1`,
    `${api}/git/trees/${root}`,
    `${api}/git/trees/${directory}?recursive=1`,
    encodeURI(raw + original.path)
  ]);
  const zip = await JSZip.loadAsync(saveAs.mock.calls[0].arguments[0], { checkCRC32: true });
  assert.deepEqual(await zip.file(original.path).async('uint8array'), binary);
});

test('invalid default commit data stops the download before listing files', async t => {
  controls.branch.value = '';
  const responses = mockRepository(t);
  responses.set(`${api}/commits?per_page=1`, null);
  t.mock.method(console, 'error', () => {});
  await submit();
  assert.equal(controls['status-text'].textContent, 'GitHub returned invalid commit data');
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(saveAs.mock.callCount(), 0);
});

test('nested downloads fetch each blob once and keep every relative file without extra directory records', async t => {
  mockRepository(t);
  await submit();
  assert.equal(controls['status-text'].textContent, 'ZIP downloaded');
  assert.equal(saveAs.mock.callCount(), 1);
  const [blob, name] = saveAs.mock.calls[0].arguments;
  assert.equal(name, 'src.zip');
  assert.equal(blob.type, 'application/zip');
  const zip = await JSZip.loadAsync(blob, { checkCRC32: true });
  assert.deepEqual(Object.keys(zip.files).sort(), files.map(file => file.path));
  for (const { path, data } of files) {
    assert.deepEqual(await zip.file(path).async('uint8array'), data);
  }
  const requests = fetch.mock.calls.map(call => call.arguments[0]);
  assert.equal(requests.filter(url => url.startsWith(raw)).length, 3);
});

test('blob reuse ends with the download and a later anonymous request uses raw URLs', async t => {
  mockRepository(t);
  controls.token.value = 'synthetic';
  await submit();
  assert.equal(controls.token.value, '');
  const first = fetch.mock.calls.map(call => call.arguments);
  assert.ok(first.every(([url, options]) => url.startsWith(api) && options.headers.Authorization === 'Bearer synthetic'));
  const blobs = first.filter(([url]) => url.startsWith(`${api}/git/blobs/`));
  assert.equal(blobs.length, 3);
  assert.ok(blobs.every(([, options]) => options.headers.Accept === 'application/vnd.github.raw+json'));

  await submit();
  const second = fetch.mock.calls.slice(first.length).map(call => call.arguments);
  assert.ok(second.every(([, options]) => !options.headers.Authorization));
  assert.equal(second.filter(([url]) => url.startsWith(raw)).length, 3);
  assert.equal(saveAs.mock.callCount(), 2);
});

for (const [description, tree, error] of [
  ['conflicting sizes', [original, { ...copy, size: 0 }], /size.*copy\/nested\.bin/i],
  ['an unsafe path', [original, { ...copy, path: '../escape' }], /invalid file data/],
  ['an oversized ZIP', [original, copy].map(entry => ({ ...entry, size: MAX_TOTAL_BYTES / 2 + 1 })), /MiB limit/],
  ['too many files', Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ ...empty, path: String(i) })), /file limit/]
]) {
  test(`rejects ${description} before transferring shared blobs`, async t => {
    mockRepository(t, tree);
    t.mock.method(console, 'error', () => {});
    await submit();
    assert.match(controls['status-text'].textContent, error);
    assert.equal(fetch.mock.calls.some(call => call.arguments[0].startsWith(raw)), false);
    assert.equal(saveAs.mock.callCount(), 0);
  });
}

for (const size of [binary.length - 1, binary.length + 1]) {
  test(`a shared response must match its declared size of ${size} bytes`, async t => {
    mockRepository(t, [original, copy].map(entry => ({ ...entry, size })));
    t.mock.method(console, 'error', () => {});
    await submit();
    assert.match(controls['status-text'].textContent, /size.*čeština\.bin/);
    assert.equal(fetch.mock.calls.filter(call => call.arguments[0].startsWith(raw)).length, 1);
    assert.equal(saveAs.mock.callCount(), 0);
  });
}

test('Cancel releases the form before ZIP generation finishes and saves nothing', async t => {
  mockRepository(t);
  const generate = JSZip.prototype.generateInternalStream;
  let finished = false;
  let canceled = false;
  t.mock.method(JSZip.prototype, 'generateInternalStream', function (options) {
    const stream = generate.call(this, options);
    stream.on('data', () => {
      if (!canceled) {
        canceled = true;
        submit();
      }
    });
    stream.on('end', () => { finished = true; });
    return stream;
  });

  await submit();
  assert.equal(controls['status-text'].textContent, 'Canceled');
  assert.equal(controls.submit.disabled, false);
  assert.equal(saveAs.mock.callCount(), 0);
  assert.equal(finished, false);
});
