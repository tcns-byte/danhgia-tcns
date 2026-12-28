// Giả lập đủ phần Google Apps Script mà Code.gs dùng, để chạy thử không cần Google.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function taoMoiTruong(bangDau, tuyChon = {}) {
  const kho = { props: { PROXY_KEY: 'khoa-thu' }, cache: {}, mail: [], file: [], log: [], gio: tuyChon.gio || null };
  const dong = (n, m) => Array.from({ length: n }, () => Array(m).fill(''));
  const bytes = b => Array.from(new Int8Array(b));

  class Vung {
    constructor(sh, r, c, n, m) {
      if (r < 1 || c < 1 || n < 1 || m < 1 || r + n - 1 > sh.o.length || c + m - 1 > sh.o[0].length) throw new Error('Ngoài phạm vi: ' + [sh.ten, r, c, n, m]);
      Object.assign(this, { sh, r, c, n, m });
    }
    getValues() { return Array.from({ length: this.n }, (_, i) => this.sh.o[this.r - 1 + i].slice(this.c - 1, this.c - 1 + this.m)); }
    getDisplayValues() { return this.getValues().map(x => x.map(String)); }
    setValues(v) {
      if (v.length !== this.n || v.some(x => x.length !== this.m)) throw new Error('Sai kích thước ' + this.sh.ten);
      v.forEach((x, i) => x.forEach((y, j) => {
        if (y === undefined || y === null) throw new Error('Giá trị trống ở ' + this.sh.ten + ' cột ' + (j + 1));
        if (typeof y === 'string' && /^[=+]/.test(y)) throw new Error('Công thức lọt vào ' + this.sh.ten + ': ' + y);
        this.sh.o[this.r - 1 + i][this.c - 1 + j] = typeof y === 'string' && y[0] === "'" ? y.slice(1) : y;
      }));
      return this;
    }
    setNumberFormat() { return this; } setBackground() { return this; } setFontColor() { return this; } setFontWeight() { return this; }
    setNumberFormats(f) { if (f.length !== this.n || f.some(x => x.length !== this.m)) throw new Error('Sai kích thước định dạng'); return this; }
  }
  class Tab {
    constructor(ten, v) { this.ten = ten; this.o = v || dong(1000, 26); }
    getName() { return this.ten; } setName(t) { this.ten = t; return this; } setFrozenRows() {}
    getMaxRows() { return this.o.length; } getMaxColumns() { return this.o[0].length; }
    getLastRow() { for (let i = this.o.length; i; i--) if (this.o[i - 1].some(x => x !== '')) return i; return 0; }
    getLastColumn() { return this.o.reduce((m, r) => { for (let j = r.length; j > m; j--) if (r[j - 1] !== '') return j; return m; }, 0); }
    getRange(r, c, n = 1, m = 1) { return new Vung(this, r, c, n, m); }
    getDataRange() { return new Vung(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
    insertRowsAfter(_i, n) { this.o.push(...dong(n, this.o[0].length)); }
    insertColumnsAfter(_i, n) { this.o.forEach(r => r.push(...Array(n).fill(''))); }
    deleteRow(i) { this.deleteRows(i, 1); } deleteRows(i, n) { this.o.splice(i - 1, n); }
  }
  class File {
    constructor(ten, tabs) { this.ten = ten; this.tabs = tabs; }
    getSheetByName(t) { return this.tabs.find(x => x.ten === t) || null; } getSheets() { return this.tabs; }
    insertSheet(t) { const x = new Tab(t); this.tabs.push(x); return x; } getSpreadsheetTimeZone() { return 'Asia/Ho_Chi_Minh'; } getUrl() { return 'https://docs.google.com/thu/' + this.ten; }
  }
  const tuBang = (ten, b) => new File(ten, Object.entries(b).map(([t, v]) => {
    const x = new Tab(t); v.forEach((r, i) => r.forEach((y, j) => { x.o[i][j] = y; })); return x;
  }));
  const chinh = tuBang('chinh', bangDau);
  kho.themNgoai = (id, b) => { kho.ngoai = { ...kho.ngoai, [id]: tuBang(id, b) }; return kho.ngoai[id]; };
  kho.chinh = chinh;

  const Gio = class extends Date { constructor(...a) { a.length ? super(...a) : super(kho.gio || Date.now()); } static now() { return kho.gio ? new Date(kho.gio).getTime() : Date.now(); } };
  const cache = {
    get: k => (kho.cache[k] && kho.cache[k].het > Gio.now() ? kho.cache[k].v : null),
    put: (k, v, s) => { if (typeof v !== 'string' || k.length > 250) throw new Error('cache sai'); kho.cache[k] = { v, het: Gio.now() + (s || 600) * 1000 }; },
    remove: k => { delete kho.cache[k]; }, removeAll: ks => ks.forEach(k => { delete kho.cache[k]; })
  };
  const sandbox = {
    console: { log: () => {}, error: m => kho.log.push(String(m)) }, Date: Gio, Logger: { log: m => kho.log.push(m) },
    SpreadsheetApp: { getActiveSpreadsheet: () => chinh, flush() {}, openById: id => { if (!kho.ngoai || !kho.ngoai[id]) throw new Error('Không mở được ' + id); return kho.ngoai[id]; }, create: t => { const f = new File(t, [new Tab('Sheet1')]); kho.file.push(f); return f; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in kho.props ? kho.props[k] : null), setProperty: (k, v) => { kho.props[k] = v; } }) },
    CacheService: { getScriptCache: () => cache },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    MailApp: { sendEmail: m => kho.mail.push(m), getRemainingDailyQuota: () => 100 },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ t, setMimeType() { return this; } }) },
    Utilities: {
      Charset: { UTF_8: 'utf8' }, DigestAlgorithm: { SHA_256: 'sha256' }, getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (s, k) => bytes(crypto.createHmac('sha256', k).update(s).digest()),
      computeDigest: (_a, s) => bytes(crypto.createHash('sha256').update(s).digest()),
      base64EncodeWebSafe: b => Buffer.from(Int8Array.from(b)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64DecodeWebSafe: s => bytes(Buffer.from(s, 'base64url')),
      newBlob: x => ({ getBytes: () => bytes(Buffer.from(String(x))), getDataAsString: () => Buffer.from(Int8Array.from(x)).toString() }),
      formatDate: (d, tz, f) => {
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
        return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
      }
    }
  };
  const ma = new vm.Script(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'));
  // Mỗi lần gọi là một lần chạy mới, giống Apps Script thật
  kho.chay = bieuThuc => { const c = vm.createContext({ ...sandbox }); ma.runInContext(c); return vm.runInContext(bieuThuc, c); };
  kho.post = body => { const c = vm.createContext({ ...sandbox, __e: { postData: { contents: JSON.stringify(body) } } }); ma.runInContext(c); return JSON.parse(vm.runInContext('doPost(__e)', c).t); };
  kho.goi = (hanhDong, duLieu, token) => kho.post({ khoa: 'khoa-thu', hanhDong, duLieu, token, ip: '1.1.1.1' });
  kho.doc = t => { const x = chinh.getSheetByName(t); const v = x.getDataRange().getValues(); return v.slice(1).map(r => Object.fromEntries(v[0].map((h, i) => [h, r[i]]))); };
  return kho;
}

const NS = ['MaNV', 'HoTen', 'TenDangNhap', 'Email', 'NgayVaoLam', 'TrangThai', 'DonViCongTac'];
const VT = ['MaNV', 'HoTen', 'DonVi', 'ChucDanh', 'VaiTro', 'LoaiPhieu', 'NguoiCham', 'DonViCham'];
const BGH = 'Ban Giám hiệu', BC = 'Bộ môn A', PQ = 'Phòng D', TDV = 'Trưởng đơn vị';
// TD004 là HR tổng. duLieuDonVi thêm HR riêng cho Bộ môn A (hrbma) và Phòng D (hrpd)
const duLieuThu = () => ({
  NhanSu: [NS,
    ['TD001', 'Hiệu Trưởng Mẫu', 'hieutruong', 'ht@example.com', '', 'Đang làm', 'Bộ môn B'],
    ['TD002', 'Phó Hiệu Trưởng Mẫu', 'phohieutruong', 'pht@example.com', '', 'Đang làm', BC],
    ['TD003', 'Trưởng Phòng Mẫu', 'truongphong', 'tp@example.com', '', 'Đang làm', PQ],
    ['TD004', 'Nhân Sự Mẫu', 'hr', 'hr@example.com', '', 'Đang làm', PQ],
    ['TD005', 'Trần Thị Ví Dụ', 'vidu', 'vd@example.com', '', 'Đang làm', PQ],
    ['TD006', 'Lê Văn Thử', 'thu', '', '', 'Đang làm', PQ],
    ['TD007', 'Phạm Thị Minh Họa', 'minhhoa', '', '', 'Đang làm', BC]],
  ViTri: [VT,
    ['TD002', 'Phó Hiệu Trưởng Mẫu', BC, 'Trưởng bộ môn', TDV, 'GV', 'TD002', BC],
    ['TD001', 'Hiệu Trưởng Mẫu', 'Bộ môn B', 'Trưởng bộ môn', TDV, 'GV', '', ''],
    ['TD002', 'Phó Hiệu Trưởng Mẫu', BC, 'Trưởng bộ môn', TDV, 'HCHTPV', 'TD001', BGH],
    ['TD002', 'Phó Hiệu Trưởng Mẫu', BGH, 'Phó Hiệu trưởng', 'Nhân viên', 'HCHTPV', 'TD001', BGH],
    ['TD001', 'Hiệu Trưởng Mẫu', BGH, 'Hiệu trưởng', TDV, 'HCHTPV', '', ''],
    ['TD003', 'Trưởng Phòng Mẫu', PQ, 'Trưởng phòng', TDV, 'HCHTPV', 'TD001', BGH],
    ['TD004', 'Nhân Sự Mẫu', PQ, 'Chuyên viên', 'HR tổng', 'HCHTPV', '', ''],
    ['TD005', 'Trần Thị Ví Dụ', PQ, 'Chuyên viên', 'Nhân viên', 'HCHTPV', '', ''],
    ['TD006', 'Lê Văn Thử', PQ, 'Chuyên viên', 'Nhân viên', 'HCHTPV', '', ''],
    ['TD007', 'Phạm Thị Minh Họa', BC, 'Trợ giảng', 'Nhân viên', 'GV', '', '']]
});
const duLieuDonVi = () => {
  const d = duLieuThu();
  d.NhanSu.push(['TD008', 'Nhân Sự Bộ Môn', 'hrbma', 'hrbma@example.com', '', 'Đang làm', BC], ['TD009', 'Nhân Sự Phòng D', 'hrpd', 'hrpd@example.com', '', 'Đang làm', PQ]);
  d.ViTri.push(['TD008', 'Nhân Sự Bộ Môn', BC, 'Chuyên viên', 'HR', 'HCHTPV', '', ''], ['TD009', 'Nhân Sự Phòng D', PQ, 'Chuyên viên', 'HR', 'HCHTPV', '', '']);
  return d;
};
module.exports = { taoMoiTruong, duLieuThu, duLieuDonVi };
