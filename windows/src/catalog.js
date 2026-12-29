// 款式图片：读用户自己选的文件夹，给聊天里的「款式」用。只读，不改、不删、不上传。
// 网页那边只拿得到编号和缩略图，拿不到文件路径；也只能取这个文件夹里列出来的图片
'use strict';
const path = require('path');
const fs = require('fs');

const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MAX_FILES = 8000, MAX_DEPTH = 5, MAX_SIZE = 40 * 1024 * 1024, MAX_PICK = 30, MAX_TOTAL = 150 * 1024 * 1024;
const cmp = new Intl.Collator('zh-CN', { numeric: true }).compare;

module.exports = ({ store, nativeImage }) => {
  let dir = '', files = new Map(); // 编号（相对路径）→ 完整路径
  const thumbs = new Map();

  async function list() {
    dir = store().get('catDir', '');
    files = new Map();
    if (!dir) return { ok: true, dir: '', items: [], other: 0 };
    const items = [];
    let other = 0;
    async function walk(d, rel, depth) {
      const all = await fs.promises.readdir(d, { withFileTypes: true });
      for (const x of all) {
        if (items.length >= MAX_FILES) return;
        if (/^[.~$]/.test(x.name)) continue;
        const full = path.join(d, x.name), r = rel ? rel + '/' + x.name : x.name;
        if (x.isDirectory()) { if (depth < MAX_DEPTH) await walk(full, r, depth + 1).catch(() => {}); continue; }
        if (!x.isFile()) continue;
        const ext = path.extname(x.name).slice(1).toLowerCase();
        if (!TYPES[ext]) { if (!/^(db|ini|txt)$/.test(ext)) other++; continue; }
        files.set(r, full);
        const seg = r.split('/');
        items.push({ id: r, name: x.name.slice(0, x.name.length - ext.length - 1), cat: seg.length > 1 ? seg[0] : '', sub: seg.length > 2 ? seg[seg.length - 2] : '' });
      }
    }
    try { await walk(dir, '', 0); } catch (e) { return { ok: false, dir: path.basename(dir), items: [], other: 0, error: '这个文件夹打不开了，可能改了名字、移走了，或者 U 盘没插。重新选一次。' }; }
    items.sort((a, b) => cmp(a.cat, b.cat) || cmp(a.id, b.id));
    return { ok: true, dir: path.basename(dir) || dir, items, other, more: items.length >= MAX_FILES };
  }

  async function small(full) {
    let img = null;
    try { img = await nativeImage.createThumbnailFromPath(full, { width: 300, height: 300 }); } catch (_) {}
    if (!img || img.isEmpty()) {
      const st = await fs.promises.stat(full);
      if (/\.webp$/i.test(full)) return st.size < 4e6 ? 'data:image/webp;base64,' + (await fs.promises.readFile(full)).toString('base64') : '';
      if (st.size > MAX_SIZE) return '';
      img = nativeImage.createFromBuffer(await fs.promises.readFile(full));
      if (img.isEmpty()) return '';
      const s = img.getSize();
      img = img.resize(s.width > s.height ? { width: Math.min(300, s.width) } : { height: Math.min(300, s.height) });
    }
    return 'data:image/jpeg;base64,' + img.toJPEG(82).toString('base64');
  }
  async function thumb(id) {
    const full = files.get(String(id));
    if (!full) return '';
    if (thumbs.has(full)) return thumbs.get(full);
    let url = '';
    try { url = await small(full); } catch (_) {}
    thumbs.set(full, url);
    if (thumbs.size > 600) thumbs.delete(thumbs.keys().next().value);
    return url;
  }

  // 选好的原图
  async function read(ids) {
    const out = [], bad = [];
    let total = 0;
    for (const id of (Array.isArray(ids) ? ids : []).slice(0, MAX_PICK)) {
      const full = files.get(String(id)), name = path.basename(String(id));
      try {
        if (!full) throw new Error('没有');
        const st = await fs.promises.stat(full);
        total += st.size;
        if (st.size > MAX_SIZE || total > MAX_TOTAL) throw new Error('太大');
        out.push({ name, mime: TYPES[path.extname(full).slice(1).toLowerCase()], b64: (await fs.promises.readFile(full)).toString('base64') });
      } catch (_) { bad.push(name); }
    }
    return { files: out, bad };
  }
  return { list, thumb, read };
};
