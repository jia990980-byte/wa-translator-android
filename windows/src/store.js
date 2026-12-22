// 设置和通话记录：存在本机的一个 JSON 文件里。Key 和代理密码用 Windows 自带的加密保存。
const fs = require('fs');
const path = require('path');
const { safeStorage } = require('electron');

const SECRET = ['aliKey', 'proxyPass'];

class Store {
  constructor(file) {
    this.file = file;
    this.listeners = [];
    this.data = {};
    try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) {}
    for (const k of SECRET) {
      const v = this.data[k];
      if (typeof v === 'string' && v.startsWith('enc:')) {
        try { this.data[k] = safeStorage.decryptString(Buffer.from(v.slice(4), 'base64')); } catch (_) { this.data[k] = ''; }
      }
    }
  }
  all() { return { ...this.data }; }
  get(k, def) { return k in this.data ? this.data[k] : def; }
  set(obj) {
    const changes = {};
    for (const [k, v] of Object.entries(obj || {})) {
      if (JSON.stringify(this.data[k]) === JSON.stringify(v)) continue;
      changes[k] = { oldValue: this.data[k], newValue: v };
      this.data[k] = v;
    }
    if (!Object.keys(changes).length) return;
    this.save();
    this.listeners.forEach((f) => f(changes));
  }
  onChange(f) { this.listeners.push(f); }
  save() {
    const out = { ...this.data };
    let canEncrypt = false;
    try { canEncrypt = safeStorage.isEncryptionAvailable(); } catch (_) {}
    for (const k of SECRET) if (canEncrypt && out[k]) out[k] = 'enc:' + safeStorage.encryptString(String(out[k])).toString('base64');
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(out));
    fs.renameSync(this.file + '.tmp', this.file);
  }
}
module.exports = Store;
