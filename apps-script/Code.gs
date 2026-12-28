/**
 * ĐÁNH GIÁ VÀ NGHỈ PHÉP - PHÒNG TỔ CHỨC - NHÂN SỰ: phần xử lý (Google Apps Script)
 *
 * HR của đơn vị nào chỉ thấy và xử lý đơn vị đó. HR tổng thấy và xử lý mọi đơn vị.
 *
 * Trình duyệt -> Cloudflare Worker (/api) -> doPost ở đây -> Google Sheet.
 *
 * Script Properties:
 *   PROXY_KEY : bắt buộc, trùng với secret PROXY_KEY trên Cloudflare
 *   BI_MAT    : tự sinh khi chạy caiDat()
 *   DIA_CHI_APP : địa chỉ trang web, dạng https://.../ (để gắn link trong email)
 *   SHEET_CU  : ID của Sheet nghỉ phép đang chạy, chỉ cần khi chạy chepNghiPhep(). Không ghi ID này vào code.
 *   THANG_BAT_DAU : không bắt buộc, dạng 2027-01 (mặc định). Trước tháng này app không nhận phiếu.
 *
 * Tab có sẵn : NhanSu, ViTri
 * Tab tự tạo : TaiKhoan, KyDanhGia, Phieu, NhatKy, DonNghi, NgayNghi (chạy caiDat() một lần)
 *
 * Tháng luôn viết dạng YYYY-MM.
 */

const MUI_GIO = 'Asia/Ho_Chi_Minh';
const CAP_CAO = 'Ban Giám hiệu';
const VAI_TRO = { NV: 'Nhân viên', TDV: 'Trưởng đơn vị', HR: 'HR', HRT: 'HR tổng' };
const LOAI_PHIEU = ['GV', 'HCHTPV'];
const DANG_LAM = 'Đang làm';
const DA_KHOA = 'Đã khóa';

const TT = { CHO: 'CHO_DUYET', DUYET: 'DA_DUYET', TU: 'TU_DUYET', TREN: 'CAP_TREN' };

const PHIEN_GIAY = 8 * 3600;
const VE_GIAY = 10 * 60;
const DN_SAI_TOI_DA = 5;
const DN_SAI_TOI_DA_IP = 60;     // cả trường có thể dùng chung một địa chỉ mạng
const DN_KHOA_GIAY = 15 * 60;
const BAM_LAP = 300;
const MK_TOI_THIEU = 8;

// Mặc định cho phiếu tháng M: mở nộp ngày 25 tháng M, nộp đến ngày 10, duyệt đến ngày 15 của tháng sau. HR đổi được từng tháng.
const NGAY_MO = '25', NGAY_HAN_NOP = '10', NGAY_HAN_DUYET = '15';
const THUONG_TOI_DA = 7;
const TU_TOI_DA = 100;

// ---------- Thang điểm (theo mẫu phiếu chính thức, dùng chung cho GV và HCHTPV) ----------
function buoc_(max) { const a = []; for (let v = 0; v <= max; v += 0.5) a.push(v); return a; }
const THANG_DIEM = {
  i11: buoc_(2), i12: buoc_(2), i13: buoc_(2), i14: buoc_(2), i15: buoc_(2),
  i211: buoc_(1), i212: buoc_(1), i213: buoc_(1), i221: buoc_(2), i222: buoc_(1),
  i231: buoc_(1), i232: buoc_(1), i241: buoc_(1), i242: buoc_(1),
  i31: buoc_(4), i32: buoc_(3), i33: buoc_(3),
  ii1: [0, 14, 15, 16, 17, 18, 18.5, 19, 19.5, 20],
  ii2: [0, 12, 13, 14, 15, 16, 17, 18, 19, 20],
  ii3: [0, 22, 23, 24, 25, 26, 27, 28, 29, 30]
};
const MUC = Object.keys(THANG_DIEM);

function xepLoai_(tong) { return tong >= 90 ? 'A+' : tong >= 70 ? 'A' : tong >= 50 ? 'B' : 'C'; }

// ---------- Cấu trúc các tab ----------
const COT = {
  NhanSu: ['MaNV', 'HoTen', 'TenDangNhap', 'Email', 'NgayVaoLam', 'TrangThai', 'DonViCongTac'],
  ViTri: ['MaNV', 'HoTen', 'DonVi', 'ChucDanh', 'VaiTro', 'LoaiPhieu', 'NguoiCham', 'DonViCham'],
  TaiKhoan: ['MaNV', 'Muoi', 'Bam', 'PhaiDoi', 'PhienBan', 'CapNhat'],
  KyDanhGia: ['Thang', 'DonVi', 'HanNop', 'HanDuyet', 'TrangThai', 'GhiChu', 'MoTu'],
  Phieu: ['ID', 'Thang', 'NopLuc', 'MaNV', 'HoTen', 'DonVi', 'ChucDanh', 'LoaiPhieu'].concat(MUC,
    ['TongKPI', 'Thuong', 'MoTaThuong', 'TongDiem', 'XepLoai', 'CanCu', 'TrangThai',
     'NguoiDuyet', 'DuyetLuc', 'ThuongDuyet', 'DiemDuyet', 'LoaiDuyet', 'GhiChuDuyet']),
  NhatKy: ['ThoiGian', 'MaNV', 'HoTen', 'HanhDong', 'ChiTiet'],
  DonNghi: ['ID', 'MaNV', 'HoTen', 'DonVi', 'TuNgay', 'DenNgay', 'SoNgay', 'Buoi', 'Loai', 'LyDo', 'DinhKem', 'TrangThai',
    'NguoiDuyet', 'GhiChuDuyet', 'NguoiXacNhan', 'GhiChuHR', 'TaoLuc', 'CapNhat', 'TraPhep', 'LichSu'],
  NgayNghi: ['NamHoc', 'Loai', 'TuNgay', 'DenNgay', 'GhiChu']
};

// ======================= CÀI ĐẶT (chạy tay trong Apps Script) =======================

/** Chạy một lần: tạo các tab còn thiếu và khóa bí mật. Chạy lại không làm mất dữ liệu. */
function caiDat() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('BI_MAT')) p.setProperty('BI_MAT', ngauNhien_() + ngauNhien_());
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ['NhanSu', 'ViTri'].forEach(function (t) {
    if (!ss.getSheetByName(t)) throw new Error('Thiếu tab ' + t);
  });
  ['TaiKhoan', 'KyDanhGia', 'Phieu', 'NhatKy', 'DonNghi', 'NgayNghi'].forEach(function (t) { tab_(t, true); });
  xoaCache_();
  Logger.log(p.getProperty('PROXY_KEY') ? 'Cài đặt xong.' : 'Đã tạo tab. CÒN THIẾU: Script Property PROXY_KEY.');
}

// ======================= CỔNG VÀO =======================

class LoiApp extends Error {
  constructor(thongBao, ma) { super(thongBao); this.ma = ma || 'LOI'; }
}

// quyen: null = chưa cần đăng nhập, 'nv' = mọi người, 'cham' = người chấm (tự kiểm từng phiếu),
// 'hr' = HR đơn vị và HR tổng (từng hàm tự giới hạn theo đơn vị), 'tong' = chỉ HR tổng
const HANH_DONG = {
  dangNhap: [null, dangNhap_], doiMatKhau: [null, doiMatKhau_],
  trangChu: ['nv', trangChu_], layPhieu: ['nv', layPhieu_], nopPhieu: ['nv', nopPhieu_], lichSu: ['nv', lichSu_],
  dsCham: ['cham', dsCham_], chiTiet: ['cham', chiTiet_], duyet: ['cham', duyet_],
  boDuyet: ['cham', boDuyet_], duyetTatCa: ['cham', duyetTatCa_],
  theoDoi: ['hr', theoDoi_], nhac: ['hr', nhac_], luuKy: ['hr', luuKy_], khoaKy: ['hr', khoaKy_], moKy: ['hr', moKy_],
  dsNhanSu: ['hr', dsNhanSu_], luuNguoi: ['hr', luuNguoi_], luuViTri: ['hr', luuViTri_], xoaViTri: ['hr', xoaViTri_],
  datLaiMatKhau: ['hr', datLaiMatKhau_], baoCao: ['hr', baoCao_], nhatKy: ['hr', nhatKy_],
  namXem: ['tong', namXem_], namSaoLuu: ['tong', namSaoLuu_], namDon: ['tong', namDon_],
  npTrang: ['nv', npTrang_], npTao: ['nv', npTao_], npHuy: ['nv', npHuy_], npTra: ['nv', npTra_],
  npDsDuyet: ['cham', npDsDuyet_], npDuyet: ['cham', npDuyet_],
  npHR: ['hr', npHR_], npXacNhan: ['hr', npXacNhan_], npXuLyTra: ['hr', npXuLyTra_],
  dsNgayNghi: ['hr', dsNgayNghi_], luuNgayNghi: ['tong', luuNgayNghi_], xoaNgayNghi: ['tong', xoaNgayNghi_]
};

function doGet() { return ContentService.createTextOutput('OK'); }

function doPost(e) {
  let kq;
  try {
    const b = JSON.parse(e.postData.contents);
    const khoa = PropertiesService.getScriptProperties().getProperty('PROXY_KEY');
    if (!khoa || !bangNhau_(String(b.khoa || ''), khoa)) throw new LoiApp('Không có quyền truy cập', 'CAM');
    const hd = Object.prototype.hasOwnProperty.call(HANH_DONG, b.hanhDong) ? HANH_DONG[b.hanhDong] : null;
    if (!hd) throw new LoiApp('Yêu cầu không hợp lệ', 'SAI');
    let toi = null;
    if (hd[0]) {
      toi = nguoiDung_(b.token);
      if ((hd[0] === 'hr' || hd[0] === 'tong') && !toi.laHR) throw new LoiApp('Chức năng này chỉ dành cho HR', 'CAM');
      if (hd[0] === 'tong' && !toi.laTong) throw new LoiApp('Chức năng này chỉ dành cho HR tổng', 'CAM');
    }
    kq = { ok: true, duLieu: hd[1](b.duLieu || {}, toi, b) };
  } catch (err) {
    if (err instanceof LoiApp) kq = { ok: false, loi: err.message, ma: err.ma };
    else { console.error(err && err.stack || err); kq = { ok: false, loi: 'Hệ thống gặp lỗi. Vui lòng thử lại sau.', ma: 'HE_THONG' }; }
  }
  return ContentService.createTextOutput(JSON.stringify(kq)).setMimeType(ContentService.MimeType.JSON);
}

// ======================= ĐĂNG NHẬP =======================

function dangNhap_(d, _toi, b) {
  const ten = chu_(d.tenDangNhap).toLowerCase(), mk = String(d.matKhau || '');
  if (!ten || !mk) throw new LoiApp('Vui lòng nhập tên đăng nhập và mật khẩu', 'SAI');
  const c = CacheService.getScriptCache();
  const k1 = 'sai:' + bamNgan_(ten), k2 = 'saiip:' + bamNgan_(chu_(b.ip) || 'x');
  if (Number(c.get(k1) || 0) >= DN_SAI_TOI_DA || Number(c.get(k2) || 0) >= DN_SAI_TOI_DA_IP)
    throw new LoiApp('Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.', 'TAM_KHOA');

  const n = nhanSu_().find(function (x) { return x.TenDangNhap.toLowerCase() === ten; });
  const tk = n && taiKhoan_(n.MaNV);
  const dung = !!n && (tk.PhaiDoi ? bangNhau_(mk.trim().toLowerCase(), ten) : bangNhau_(bam_(mk, tk.Muoi), tk.Bam));
  if (!n || !dung || n.TrangThai === DA_KHOA) {
    c.put(k1, String(Number(c.get(k1) || 0) + 1), DN_KHOA_GIAY);
    c.put(k2, String(Number(c.get(k2) || 0) + 1), DN_KHOA_GIAY);
    throw new LoiApp('Tên đăng nhập hoặc mật khẩu không đúng', 'SAI_MK');
  }
  c.remove(k1);

  return sauXacThuc_(n, tk);
}

function sauXacThuc_(n, tk) {
  if (tk.PhaiDoi) return { buoc: 'doiMatKhau', ve: kyVe_({ m: n.MaNV, b: 'doi', p: tk.PhienBan }, VE_GIAY) };
  nhatKyGhi_({ MaNV: n.MaNV, HoTen: n.HoTen }, 'Đăng nhập', '');
  return { buoc: 'xong', token: kyVe_({ m: n.MaNV, b: 'phien', p: tk.PhienBan }, PHIEN_GIAY) };
}

/** Lần đầu: gửi kèm `ve`. Khi đang đăng nhập: gửi `token` và mật khẩu cũ. */
function doiMatKhau_(d, _toi, b) {
  const moi = String(d.moi || '');
  const v = d.ve ? moVe_(d.ve, 'doi') : moVe_(b.token, 'phien');
  const x = taiKhoanCuaVe_(v);
  if (!d.ve && (x.tk.PhaiDoi || !bangNhau_(bam_(String(d.cu || ''), x.tk.Muoi), x.tk.Bam))) throw new LoiApp('Mật khẩu hiện tại không đúng', 'SAI_MK');
  if (moi.length < MK_TOI_THIEU || moi.length > 100) throw new LoiApp('Mật khẩu mới cần ít nhất ' + MK_TOI_THIEU + ' ký tự', 'SAI');
  if (moi.toLowerCase().indexOf(x.n.TenDangNhap.toLowerCase()) >= 0) throw new LoiApp('Mật khẩu không được chứa tên đăng nhập', 'SAI');
  if (!x.tk.PhaiDoi && bangNhau_(bam_(moi, x.tk.Muoi), x.tk.Bam)) throw new LoiApp('Mật khẩu mới phải khác mật khẩu cũ', 'SAI');
  const pb = datMatKhau_(x.n.MaNV, moi);
  nhatKyGhi_(x.n, 'Đổi mật khẩu', '');
  return { buoc: 'xong', token: kyVe_({ m: x.n.MaNV, b: 'phien', p: pb }, PHIEN_GIAY) };
}

/**
 * Người chưa có dòng trong TaiKhoan, hoặc vừa được đặt lại (PhaiDoi = x), đăng nhập bằng
 * mật khẩu trùng tên đăng nhập và phải đổi ngay.
 */
function taiKhoan_(maNV) {
  return bang_('TaiKhoan').find(function (x) { return x.MaNV === maNV; }) ||
    { MaNV: maNV, Muoi: '', Bam: '', PhaiDoi: 'x', PhienBan: 0, _dong: 0 };
}

/** mk trống = đặt lại về mật khẩu mặc định */
function datMatKhau_(maNV, mk) {
  return khoa_(function () {
    const tk = taiKhoan_(maNV), m = ngauNhien_(), pb = Number(tk.PhienBan) + 1;
    const dong = [maNV, mk ? m : '', mk ? bam_(mk, m) : '', mk ? '' : 'x', pb, bayGio_()];
    if (tk._dong) ghiDong_('TaiKhoan', tk._dong, dong); else ghiThem_('TaiKhoan', [dong]);
    return pb;
  });
}

function taiKhoanCuaVe_(v) {
  const n = nhanSu_().find(function (x) { return x.MaNV === v.m; });
  const tk = taiKhoan_(v.m);
  if (!n || n.TrangThai === DA_KHOA || Number(tk.PhienBan) !== Number(v.p))
    throw new LoiApp('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'HET_PHIEN');
  return { n: n, tk: tk };
}

function nguoiDung_(token) {
  const x = taiKhoanCuaVe_(moVe_(token, 'phien'));
  if (x.tk.PhaiDoi) throw new LoiApp('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'HET_PHIEN');
  return hoSo_(x.n);
}

function hoSo_(n) {
  const vt = viTri_().filter(function (v) { return v.MaNV === n.MaNV; });
  const tong = vt.some(function (v) { return v.VaiTro === VAI_TRO.HRT; });
  const dv = duyNhat_(vt.filter(function (v) { return v.VaiTro === VAI_TRO.HR; }).map(function (v) { return v.DonVi; }));
  return { MaNV: n.MaNV, HoTen: n.HoTen, DonViCongTac: n.DonViCongTac, viTri: vt, laTong: tong, dvHR: dv, laHR: tong || dv.length > 0 };
}

// ======================= PHẠM VI CỦA HR =======================

function trongQuyen_(toi, donVi) { return toi.laTong || toi.dvHR.indexOf(donVi) >= 0; }
function canTrongQuyen_(toi, donVi) {
  if (!trongQuyen_(toi, donVi)) throw new LoiApp('Bạn chỉ quản lý được ' + (toi.dvHR.join(', ') || 'đơn vị của mình'), 'CAM');
}
/** Đơn vị HR đang chọn xem: '' = tất cả (chỉ HR tổng). HR đơn vị không chọn gì thì lấy đơn vị của mình. */
function phamVi_(d, toi) {
  const dv = chu_(d.donVi);
  if (!dv) return toi.laTong ? '' : toi.dvHR[0];
  canTrongQuyen_(toi, dv);
  return dv;
}
function dsPhamVi_(toi) { return toi.laTong ? [''].concat(duyNhat_(viTri_().map(function (v) { return v.DonVi; })).sort(soSanh_)) : toi.dvHR; }

/** HR phụ trách một người: HR của đơn vị đó, không có thì HR tổng. Không bao giờ là chính người đó. Mảng rỗng = không còn ai. */
function hrPhuTrach_(maNV, donVi) {
  const con = dangLam_(), loc = function (f) {
    return duyNhat_(viTri_().filter(function (v) { return f(v) && con[v.MaNV] && v.MaNV !== maNV; }).map(function (v) { return v.MaNV; }));
  };
  const rieng = loc(function (v) { return v.VaiTro === VAI_TRO.HR && v.DonVi === donVi; });
  return rieng.length ? rieng : loc(function (v) { return v.VaiTro === VAI_TRO.HRT; });
}
/** HR đơn vị không được sửa tài khoản của HR tổng, hay của người đang làm HR ở đơn vị khác */
function quanLyDuoc_(toi, n) {
  if (toi.laTong) return true;
  return trongQuyen_(toi, n.DonViCongTac) && !viTri_().some(function (v) {
    return v.MaNV === n.MaNV && (v.VaiTro === VAI_TRO.HRT || v.VaiTro === VAI_TRO.HR && toi.dvHR.indexOf(v.DonVi) < 0);
  });
}
function canQuanLy_(toi, n) {
  if (!quanLyDuoc_(toi, n)) throw new LoiApp('Tài khoản này do ' + (trongQuyen_(toi, n.DonViCongTac) ? 'HR tổng' : 'HR của ' + n.DonViCongTac + ' hoặc HR tổng') + ' quản lý', 'CAM');
}

// ======================= AI CHẤM PHIẾU NÀO =======================
/**
 * Trả về { kieu, nguoi: [MaNV], muc } cho một vị trí:
 *   TREN : Hiệu trưởng (Trưởng đơn vị của Ban Giám hiệu, không ghi người chấm) -> nộp cấp trên
 *   TU   : tự duyệt (NguoiCham là chính mình, hoặc phiếu GV của Trưởng đơn vị ngay tại đơn vị mình)
 *   CHAM : do người trong `nguoi` chấm; đơn vị chưa có trưởng thì HR đơn vị chấm
 * Trưởng đơn vị không ghi người chấm: trưởng Ban Giám hiệu chấm, chưa khai thì là TREN
 */
function aiCham_(v) {
  const vt = viTri_(), con = {};
  nhanSu_().forEach(function (n) { if (n.TrangThai !== DA_KHOA) con[n.MaNV] = true; });
  if (!v.NguoiCham && v.DonVi === CAP_CAO && v.VaiTro === VAI_TRO.TDV) return { kieu: 'TREN', nguoi: [], muc: '' };
  if (v.NguoiCham) {
    if (v.NguoiCham === v.MaNV) return { kieu: 'TU', nguoi: [v.MaNV], muc: v.DonVi };
    if (con[v.NguoiCham]) return { kieu: 'CHAM', nguoi: [v.NguoiCham], muc: v.DonViCham || v.DonVi };
  }
  const truong = vt.filter(function (x) { return x.DonVi === v.DonVi && x.VaiTro === VAI_TRO.TDV && con[x.MaNV]; })
    .map(function (x) { return x.MaNV; });
  if (v.LoaiPhieu === 'GV' && !v.NguoiCham && truong.indexOf(v.MaNV) >= 0) return { kieu: 'TU', nguoi: [v.MaNV], muc: v.DonVi };
  const khac = duyNhat_(truong.filter(function (m) { return m !== v.MaNV; }));
  if (khac.length) return { kieu: 'CHAM', nguoi: khac, muc: v.DonVi };
  if (truong.indexOf(v.MaNV) >= 0) {        // phiếu của trưởng đơn vị: cấp trên chấm; chưa khai cấp trên thì chỉ ghi nhận đã nộp
    const cao = duyNhat_(vt.filter(function (x) { return x.DonVi === CAP_CAO && x.VaiTro === VAI_TRO.TDV && con[x.MaNV] && x.MaNV !== v.MaNV; })
      .map(function (x) { return x.MaNV; }));
    return cao.length ? { kieu: 'CHAM', nguoi: cao, muc: v.DonVi } : { kieu: 'TREN', nguoi: [], muc: '' };
  }
  return { kieu: 'CHAM', nguoi: hrPhuTrach_(v.MaNV, v.DonVi), muc: v.DonVi };
}

function khoaViTri_(v) { return [v.MaNV, v.DonVi, v.LoaiPhieu].join('|'); }

/** Vị trí ứng với một phiếu đã nộp; vị trí đã bị xóa thì dùng thông tin ghi trên phiếu. */
function viTriCuaPhieu_(p) {
  const k = khoaViTri_(p);
  return viTri_().find(function (v) { return khoaViTri_(v) === k; }) ||
    { MaNV: p.MaNV, HoTen: p.HoTen, DonVi: p.DonVi, ChucDanh: p.ChucDanh, VaiTro: VAI_TRO.NV, LoaiPhieu: p.LoaiPhieu, NguoiCham: '', DonViCham: '' };
}

// ======================= KỲ ĐÁNH GIÁ =======================

function thangNay_() { return Utilities.formatDate(new Date(), MUI_GIO, 'yyyy-MM'); }
function homNay_() { return Utilities.formatDate(new Date(), MUI_GIO, 'yyyy-MM-dd'); }
function thangTruoc_(t) {
  const y = Number(t.slice(0, 4)), m = Number(t.slice(5));
  return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0');
}
function thangSau_(t) {
  const y = Number(t.slice(0, 4)), m = Number(t.slice(5));
  return m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0');
}
function canThang_(t) {
  t = chu_(t);
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(t)) throw new LoiApp('Tháng không hợp lệ', 'SAI');
  return t;
}
function canNgay_(s) {
  s = chu_(s);
  const m = /^(20\d\d)-(\d\d)-(\d\d)$/.exec(s);
  const d = m && new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
  if (!m || d.getUTCMonth() !== m[2] - 1 || d.getUTCDate() !== +m[3]) throw new LoiApp('Ngày không hợp lệ', 'SAI');
  return s;
}
/**
 * Kỳ của một đơn vị. Dòng có DonVi trống trong KyDanhGia là kỳ chung do HR tổng đặt;
 * dòng có DonVi là phần đơn vị đó đặt riêng. Kỳ chung đã khóa thì mọi đơn vị đều khóa.
 */
function ky_(thang, dv) {
  const tim = function (x) { return bang_('KyDanhGia').find(function (k) { return k.Thang === thang && k.DonVi === x; }) || {}; };
  const c = tim(''), r = dv ? tim(dv) : c, sau = thangSau_(thang);
  return { Thang: thang, DonVi: dv || '',
    MoTu: r.MoTu || c.MoTu || thang + '-' + NGAY_MO,
    HanNop: r.HanNop || c.HanNop || sau + '-' + NGAY_HAN_NOP,
    HanDuyet: r.HanDuyet || c.HanDuyet || sau + '-' + NGAY_HAN_DUYET,
    khoaChung: c.TrangThai === 'KHOA', khoa: c.TrangThai === 'KHOA' || r.TrangThai === 'KHOA' };
}
function canMo_(thang, dv) {
  if (ky_(thang, dv).khoa) throw new LoiApp('Tháng ' + tenThang_(thang) + ' đã khóa sổ', 'DA_KHOA');
}
/** KHOA: đã khóa sổ; CHUA: chưa tới ngày mở; MO: đang nhận phiếu; HET: hết hạn nộp, còn duyệt */
function nhanPhieu_(k) {
  const h = homNay_();
  return k.khoa ? 'KHOA' : h < k.MoTu || k.Thang < thangDau_() ? 'CHUA' : h <= k.HanNop ? 'MO' : 'HET';
}
function canNhanPhieu_(k) {
  const n = nhanPhieu_(k), t = 'Kỳ tháng ' + tenThang_(k.Thang);
  if (n === 'KHOA') canMo_(k.Thang, k.DonVi);
  if (n === 'CHUA') throw new LoiApp(k.Thang < thangDau_() ? t + ' không làm trên hệ thống này' : t + ' mở từ ' + ngayViet_(k.MoTu), 'CHUA_MO');
  if (n === 'HET') throw new LoiApp(t + ' đã hết hạn nộp ngày ' + ngayViet_(k.HanNop) + '. Vui lòng liên hệ HR.', 'HET_HAN');
}
function kyGon_(k) { return { thang: k.Thang, moTu: k.MoTu, hanNop: k.HanNop, hanDuyet: k.HanDuyet, khoa: k.khoa, khoaChung: k.khoaChung, nhan: nhanPhieu_(k) }; }
function tenThang_(t) { return t.slice(5) + '/' + t.slice(0, 4); }

/** Chỉ ghi phần thay đổi, để đơn vị chưa đặt riêng vẫn theo kỳ chung */
function ghiKy_(thang, dv, doi) {
  const cu = bang_('KyDanhGia').find(function (k) { return k.Thang === thang && k.DonVi === dv; });
  const dong = COT.KyDanhGia.map(function (c) { return antoan_(c === 'Thang' ? thang : c === 'DonVi' ? dv : doi[c] !== undefined ? doi[c] : cu ? cu[c] : c === 'TrangThai' ? 'MO' : ''); });
  if (cu) ghiDong_('KyDanhGia', cu._dong, dong); else ghiThem_('KyDanhGia', [dong]);
}

// ======================= NHÂN VIÊN =======================

/** Tháng đầu tiên dùng app này; các tháng trước đó làm trên app cũ. */
function thangDau_() {
  const t = chu_(PropertiesService.getScriptProperties().getProperty('THANG_BAT_DAU'));
  return /^20\d\d-\d\d$/.test(t) ? t : '2027-01';
}

/** Tháng đang làm, mới nhất trước: đã tới ngày mở, chưa khóa sổ, và là tháng này, tháng trước hoặc còn hạn duyệt. */
function thangMo_(dv) {
  const t = thangNay_(), tr = thangTruoc_(t), dau = thangDau_(), h = homNay_();
  return duyNhat_([t, tr].concat(bang_('KyDanhGia').map(function (k) { return k.Thang; }))).filter(function (x) {
    const k = ky_(x, dv);
    return x >= dau && !k.khoa && h >= k.MoTu && (x === t || x === tr || h <= k.HanDuyet);
  }).sort().reverse();
}
/** Kỳ gần nhất chưa tới ngày mở */
function kySapMo_(dv) {
  let t = thangNay_();
  if (t < thangDau_()) t = thangDau_();
  for (let i = 0; i < 12; i++, t = thangSau_(t)) { const k = ky_(t, dv); if (nhanPhieu_(k) === 'CHUA') return kyGon_(k); }
  return null;
}

function trangChu_(_d, toi) {
  const ps = phieu_();
  // Mỗi đơn vị có thể có kỳ riêng: các vị trí cùng tháng, cùng thời gian được gộp chung một khối
  const thang = [], nhom = {}, moCua = {}, moDv = function (dv) { return moCua[dv] = moCua[dv] || thangMo_(dv); };
  toi.viTri.forEach(function (v) {
    moDv(v.DonVi).forEach(function (t) {
      const k = kyGon_(ky_(t, v.DonVi)), g = JSON.stringify(k);
      if (!nhom[g]) { nhom[g] = { ky: k, viTri: [] }; thang.push(nhom[g]); }
      const khoa = khoaViTri_(v), p = ps.find(function (x) { return x.Thang === t && khoaViTri_(x) === khoa; });
      nhom[g].viTri.push({ khoa: khoa, donVi: v.DonVi, chucDanh: v.ChucDanh, vaiTro: v.VaiTro, loaiPhieu: v.LoaiPhieu,
        cachDuyet: aiCham_(v).kieu, phieu: p ? phieuGon_(p) : null });
    });
  });
  thang.sort(function (a, b) { return a.ky.thang < b.ky.thang ? 1 : a.ky.thang > b.ky.thang ? -1 : 0; });
  const cho = {};
  let laNguoiCham = false;
  viTri_().forEach(function (v) { if (!laNguoiCham && duocCham_(aiCham_(v), toi)) laNguoiCham = true; });
  ps.forEach(function (p) {
    if (p.TrangThai === TT.CHO && moDv(p.DonVi).indexOf(p.Thang) >= 0 && duocCham_(aiCham_(viTriCuaPhieu_(p)), toi)) cho[p.Thang] = (cho[p.Thang] || 0) + 1;
  });
  return { nguoi: { ma: toi.MaNV, hoTen: toi.HoTen, donVi: toi.DonViCongTac, laHR: toi.laHR, laTong: toi.laTong, dvHR: toi.dvHR, laNguoiCham: laNguoiCham },
    sapMo: kySapMo_(toi.viTri.length ? toi.viTri[0].DonVi : toi.DonViCongTac), nghiPhep: npTomTat_(toi), thang: thang, choDuyet: cho,
    ganDay: ps.filter(function (p) { return p.MaNV === toi.MaNV; }).sort(moiTruoc_).slice(0, 6).map(phieuGon_) };
}

function lichSu_(_d, toi) {
  return phieu_().filter(function (p) { return p.MaNV === toi.MaNV; }).sort(moiTruoc_).map(phieuGon_);
}
function moiTruoc_(a, b) { return a.Thang < b.Thang ? 1 : a.Thang > b.Thang ? -1 : 0; }

function viTriCuaToi_(toi, khoa) {
  const v = toi.viTri.find(function (x) { return khoaViTri_(x) === khoa; });
  if (!v) throw new LoiApp('Không tìm thấy vị trí này', 'KHONG_CO');
  return v;
}

function layPhieu_(d, toi) {
  const thang = canThang_(d.thang), khoa = chu_(d.viTri);
  const p = phieu_().find(function (x) { return x.Thang === thang && x.MaNV === toi.MaNV && khoaViTri_(x) === khoa; });
  const v = p ? viTriCuaPhieu_(p) : viTriCuaToi_(toi, khoa), k = ky_(thang, v.DonVi);
  const conViTri = toi.viTri.some(function (x) { return khoaViTri_(x) === khoa; });
  return { ky: kyGon_(k), donVi: v.DonVi, chucDanh: v.ChucDanh, loaiPhieu: v.LoaiPhieu, cachDuyet: aiCham_(v).kieu,
    phieu: p ? phieuDu_(p) : null,
    suaDuoc: conViTri && nhanPhieu_(k) === 'MO' && (!p || p.TrangThai !== TT.DUYET) };
}

function nopPhieu_(d, toi) {
  const thang = canThang_(d.thang);
  const v = viTriCuaToi_(toi, chu_(d.viTri));
  const diem = {};
  let kpi = 0;
  MUC.forEach(function (m) {
    const x = d.diem ? d.diem[m] : undefined;
    if (typeof x !== 'number' || THANG_DIEM[m].indexOf(x) < 0) throw new LoiApp('Còn mục chưa chấm hoặc điểm không hợp lệ', 'SAI');
    diem[m] = x; kpi += x;
  });
  const thuong = canThuong_(d.thuong);
  const moTa = thuong > 0 ? vanBan_(d.moTaThuong, 'Mô tả điểm thưởng', true) : '';
  const tong = Math.min(100, kpi + thuong), loai = xepLoai_(tong);
  const canCu = loai === 'A+' ? vanBan_(d.canCu, 'Căn cứ xác nhận vượt mức', true) : '';

  const kq = khoa_(function () {
    canNhanPhieu_(ky_(thang, v.DonVi));
    const khoa = khoaViTri_(v);
    const cu = phieu_().find(function (x) { return x.Thang === thang && khoaViTri_(x) === khoa; });
    if (cu && cu.TrangThai === TT.DUYET) throw new LoiApp('Phiếu đã được duyệt nên không sửa được', 'DA_DUYET');
    const kieu = aiCham_(v).kieu, tu = kieu === 'TU';
    const o = { ID: cu ? cu.ID : ngauNhien_().slice(0, 16), Thang: thang, NopLuc: bayGio_(), MaNV: toi.MaNV, HoTen: toi.HoTen,
      DonVi: v.DonVi, ChucDanh: v.ChucDanh, LoaiPhieu: v.LoaiPhieu, TongKPI: kpi, Thuong: thuong, MoTaThuong: antoan_(moTa),
      TongDiem: tong, XepLoai: loai, CanCu: antoan_(canCu), TrangThai: tu ? TT.TU : kieu === 'TREN' ? TT.TREN : TT.CHO,
      NguoiDuyet: tu ? toi.MaNV : '', DuyetLuc: tu ? bayGio_() : '', ThuongDuyet: tu ? thuong : '',
      DiemDuyet: tu ? tong : '', LoaiDuyet: tu ? loai : '', GhiChuDuyet: '' };
    MUC.forEach(function (m) { o[m] = diem[m]; });
    const dong = COT.Phieu.map(function (c) { return o[c]; });
    if (cu) ghiDong_('Phieu', cu._dong, dong); else ghiThem_('Phieu', [dong]);
    return { trangThai: o.TrangThai, tong: tong, loai: loai, suaLai: !!cu };
  });
  nhatKyGhi_(toi, kq.suaLai ? 'Sửa phiếu' : 'Nộp phiếu', tenThang_(thang) + ', ' + v.DonVi + ', ' + v.LoaiPhieu + ', ' + tong + ' điểm');
  return kq;
}

function canThuong_(x) {
  const t = x === undefined || x === '' || x === null ? 0 : x;
  if (typeof t !== 'number' || !(t >= 0 && t <= THUONG_TOI_DA) || t * 2 !== Math.round(t * 2))
    throw new LoiApp('Điểm thưởng từ 0 đến ' + THUONG_TOI_DA + ', mỗi bước 0,5', 'SAI');
  return t;
}
function vanBan_(s, ten, batBuoc) {
  const t = chu_(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  if (batBuoc && !t) throw new LoiApp('Vui lòng nhập: ' + ten, 'SAI');
  if (t && t.split(/\s+/).length > TU_TOI_DA || t.length > 2000) throw new LoiApp(ten + ' tối đa ' + TU_TOI_DA + ' từ', 'SAI');
  return t;
}

// ======================= NGƯỜI CHẤM =======================

function duocCham_(a, toi) { return a.kieu === 'CHAM' && a.nguoi.indexOf(toi.MaNV) >= 0; }

function dsCham_(d, toi) {
  const con = dangLam_(), cua = viTri_().filter(function (v) { return con[v.MaNV] && duocCham_(aiCham_(v), toi); });
  const dv = duyNhat_(cua.map(function (v) { return v.DonVi; }));
  const mo = duyNhat_([].concat.apply([], (dv.length ? dv : ['']).map(thangMo_))).sort().reverse();
  const thang = d.thang ? canThang_(d.thang) : (mo[0] || thangNay_());
  const daNop = {}, ds = [];
  phieu_().forEach(function (p) {
    if (p.Thang !== thang) return;
    daNop[khoaViTri_(p)] = true;
    const a = aiCham_(viTriCuaPhieu_(p));
    if (duocCham_(a, toi)) { const g = phieuGon_(p); g.muc = a.muc; g.khoaSo = ky_(thang, p.DonVi).khoa; ds.push(g); }
  });
  const chua = cua.filter(function (v) { return !daNop[khoaViTri_(v)]; })
    .map(function (v) { return { hoTen: v.HoTen, donVi: v.DonVi, chucDanh: v.ChucDanh, loaiPhieu: v.LoaiPhieu, muc: aiCham_(v).muc }; });
  const kyDv = (dv.length ? dv : ['']).map(function (x) { return kyGon_(ky_(thang, x)); });
  const k = kyDv.find(function (x) { return !x.khoa; }) || kyDv[0];
  return { ky: k, thangMo: mo, phieu: ds, chuaNop: chua };
}

function phieuToiCham_(id, toi) {
  const p = phieu_().find(function (x) { return x.ID === chu_(id); });
  if (!p) throw new LoiApp('Không tìm thấy phiếu', 'KHONG_CO');
  if (!duocCham_(aiCham_(viTriCuaPhieu_(p)), toi)) throw new LoiApp('Bạn không phải người chấm phiếu này', 'CAM');
  return p;
}
function chiTiet_(d, toi) {
  const p = phieuToiCham_(d.id, toi);
  return { phieu: phieuDu_(p), khoa: ky_(p.Thang, p.DonVi).khoa };
}

function duyet_(d, toi) {
  const thuong = canThuong_(d.thuong), diem = d.diem;
  if (typeof diem !== 'number' || !(diem >= 0 && diem <= 100) || diem * 2 !== Math.round(diem * 2))
    throw new LoiApp('Điểm duyệt từ 0 đến 100, mỗi bước 0,5', 'SAI');
  const ghiChu = vanBan_(d.ghiChu, 'Ghi chú', false);
  const p = khoa_(function () {
    const x = phieuToiCham_(d.id, toi);
    canMo_(x.Thang, x.DonVi);
    if (d.nopLuc && d.nopLuc !== x.NopLuc) throw new LoiApp('Nhân viên vừa sửa phiếu này. Vui lòng xem lại trước khi duyệt.', 'DA_DOI');
    if ((diem !== x.TongDiem || thuong !== x.Thuong) && !ghiChu) throw new LoiApp('Vui lòng ghi lý do điều chỉnh điểm', 'SAI');
    ghiDuyet_(x, toi, thuong, diem, ghiChu);
    return x;
  });
  nhatKyGhi_(toi, 'Duyệt phiếu', p.HoTen + ', ' + tenThang_(p.Thang) + ', ' + p.DonVi + ': ' + p.TongDiem + ' → ' + diem);
  return { loai: xepLoai_(diem) };
}

function ghiDuyet_(p, toi, thuong, diem, ghiChu) {
  capNhat_('Phieu', p._dong, { TrangThai: TT.DUYET, NguoiDuyet: toi.MaNV, DuyetLuc: bayGio_(), ThuongDuyet: thuong,
    DiemDuyet: diem, LoaiDuyet: xepLoai_(diem), GhiChuDuyet: antoan_(ghiChu) });
}

function boDuyet_(d, toi) {
  const p = khoa_(function () {
    const x = phieuToiCham_(d.id, toi);
    canMo_(x.Thang, x.DonVi);
    if (x.TrangThai !== TT.DUYET) throw new LoiApp('Phiếu này chưa được duyệt', 'SAI');
    capNhat_('Phieu', x._dong, { TrangThai: TT.CHO, NguoiDuyet: '', DuyetLuc: '', ThuongDuyet: '', DiemDuyet: '', LoaiDuyet: '', GhiChuDuyet: '' });
    return x;
  });
  nhatKyGhi_(toi, 'Hoàn tác duyệt', p.HoTen + ', ' + tenThang_(p.Thang) + ', ' + p.DonVi);
  return {};
}

/** Duyệt mọi phiếu đang chờ đúng theo điểm tự chấm. Phiếu A+ phải mở xem từng phiếu. */
function duyetTatCa_(d, toi) {
  const thang = canThang_(d.thang), ids = Array.isArray(d.ids) ? d.ids.map(String) : [];
  let boQua = 0;
  const so = khoa_(function () {
    let n = 0;
    phieu_().forEach(function (p) {
      if (p.Thang !== thang || p.TrangThai !== TT.CHO || ids.indexOf(p.ID) < 0) return;
      if (ky_(thang, p.DonVi).khoa || !duocCham_(aiCham_(viTriCuaPhieu_(p)), toi)) return;
      if (p.XepLoai === 'A+') { boQua++; return; }
      ghiDuyet_(p, toi, p.Thuong, p.TongDiem, '');
      n++;
    });
    return n;
  });
  if (so) nhatKyGhi_(toi, 'Duyệt tất cả', tenThang_(thang) + ': ' + so + ' phiếu');
  return { daDuyet: so, aCong: boQua };
}

// ======================= HR: KỲ ĐÁNH GIÁ =======================

function dangLam_() {
  const o = {};
  nhanSu_().forEach(function (n) { if (n.TrangThai !== DA_KHOA) o[n.MaNV] = n; });
  return o;
}

/** dv: '' = mọi đơn vị */
function tinhTrang_(thang, dv) {
  const con = dangLam_(), ps = {};
  phieu_().forEach(function (p) { if (p.Thang === thang) ps[khoaViTri_(p)] = p; });
  return viTri_().filter(function (v) { return con[v.MaNV] && (!dv || v.DonVi === dv); }).map(function (v) { return { v: v, n: con[v.MaNV], p: ps[khoaViTri_(v)] || null }; });
}

function theoDoi_(d, toi) {
  const thang = d.thang ? canThang_(d.thang) : thangNay_(), pv = phamVi_(d, toi);
  const dv = {}, chua = [];
  tinhTrang_(thang, pv).forEach(function (x) {
    const o = dv[x.v.DonVi] = dv[x.v.DonVi] || { donVi: x.v.DonVi, viTri: 0, daNop: 0, daDuyet: 0, choDuyet: 0, capTren: 0, khoa: ky_(thang, x.v.DonVi).khoa };
    o.viTri++;
    if (!x.p) { chua.push({ hoTen: x.v.HoTen, donVi: x.v.DonVi, chucDanh: x.v.ChucDanh, loaiPhieu: x.v.LoaiPhieu, coEmail: !!x.n.Email }); return; }
    o.daNop++;
    if (x.p.TrangThai === TT.CHO) o.choDuyet++; else if (x.p.TrangThai === TT.TREN) o.capTren++; else o.daDuyet++;
  });
  return { ky: kyGon_(ky_(thang, pv)), phamVi: pv, dsPhamVi: dsPhamVi_(toi), donVi: Object.keys(dv).sort(soSanh_).map(function (k) { return dv[k]; }), chuaNop: chua };
}

function nhac_(d, toi) {
  const thang = canThang_(d.thang), pv = phamVi_(d, toi);
  if (pv) canNhanPhieu_(ky_(thang, pv));
  const c = CacheService.getScriptCache(), kc = 'nhac:' + thang + ':' + bamNgan_(pv);
  if (c.get(kc)) throw new LoiApp('Vừa gửi nhắc trong vòng 1 giờ qua. Vui lòng đợi rồi gửi lại.', 'SOM');
  const gop = {}, thieu = {};
  tinhTrang_(thang, pv).forEach(function (x) {
    if (x.p || nhanPhieu_(ky_(thang, x.v.DonVi)) !== 'MO') return;
    if (!x.n.Email) { thieu[x.n.MaNV] = true; return; }
    (gop[x.n.MaNV] = gop[x.n.MaNV] || { n: x.n, dv: [] }).dv.push(x.v.DonVi + ' (' + x.v.ChucDanh + '), hạn nộp ' + ngayViet_(ky_(thang, x.v.DonVi).HanNop));
  });
  const ma = Object.keys(gop);
  if (!ma.length && !Object.keys(thieu).length) throw new LoiApp('Không có đơn vị nào đang nhận phiếu tháng này, hoặc mọi người đã nộp đủ', 'CHUA_MO');
  if (ma.length > MailApp.getRemainingDailyQuota()) throw new LoiApp('Hôm nay không còn đủ lượt gửi email cho ' + ma.length + ' người', 'HET_LUOT');
  c.put(kc, '1', 3600);
  ma.forEach(function (m) {
    const g = gop[m];
    MailApp.sendEmail({ to: g.n.Email, subject: 'Nhắc nộp phiếu đánh giá tháng ' + tenThang_(thang),
      body: 'Chào ' + g.n.HoTen + ',\n\nPhiếu đánh giá tháng ' + tenThang_(thang) + ' của bạn chưa được nộp:\n- ' + g.dv.join('\n- ') +
            (diaChi_() ? '\n\nĐăng nhập: ' + diaChi_() : '') + '\n\n' + CHU_KY, name: 'Phòng TC-NS - Đánh giá' });
  });
  nhatKyGhi_(toi, 'Nhắc nộp phiếu', tenThang_(thang) + tenPV_(pv) + ': ' + ma.length + ' email');
  return { daGui: ma.length, khongEmail: Object.keys(thieu).length };
}

function luuKy_(d, toi) {
  const thang = canThang_(d.thang), mo = canNgay_(d.moTu), nop = canNgay_(d.hanNop), duyet = canNgay_(d.hanDuyet);
  if (mo < thang + '-01') throw new LoiApp('Ngày mở không được trước ngày 01/' + tenThang_(thang), 'SAI');
  if (nop < mo) throw new LoiApp('Hạn nộp phải từ ngày mở trở đi', 'SAI');
  if (duyet < nop) throw new LoiApp('Hạn duyệt phải từ hạn nộp trở đi', 'SAI');
  const pv = phamVi_(d, toi);
  khoa_(function () { canMo_(thang, pv); ghiKy_(thang, pv, { MoTu: mo, HanNop: nop, HanDuyet: duyet }); });
  nhatKyGhi_(toi, 'Cài thời gian', tenThang_(thang) + tenPV_(pv) + ': mở ' + ngayViet_(mo) + ', nộp đến ' + ngayViet_(nop) + ', duyệt đến ' + ngayViet_(duyet));
  return {};
}
function tenPV_(pv) { return ', ' + (pv || 'tất cả đơn vị'); }
function khoaKy_(d, toi) {
  const thang = canThang_(d.thang), pv = phamVi_(d, toi);
  if (thang > thangNay_()) throw new LoiApp('Chưa đến tháng này', 'SAI');
  khoa_(function () { canMo_(thang, pv); ghiKy_(thang, pv, { TrangThai: 'KHOA' }); });
  nhatKyGhi_(toi, 'Khóa sổ', tenThang_(thang) + tenPV_(pv));
  return {};
}
function moKy_(d, toi) {
  const thang = canThang_(d.thang), lyDo = vanBan_(d.lyDo, 'Lý do mở lại', true), pv = phamVi_(d, toi);
  khoa_(function () {
    const k = ky_(thang, pv);
    if (!k.khoa) throw new LoiApp('Tháng này chưa khóa sổ', 'SAI');
    if (pv && k.khoaChung) throw new LoiApp('HR tổng đã khóa sổ tháng này cho tất cả đơn vị. Vui lòng liên hệ HR tổng để mở lại.', 'CAM');
    ghiKy_(thang, pv, { TrangThai: 'MO', GhiChu: lyDo });
  });
  nhatKyGhi_(toi, 'Mở lại sổ', tenThang_(thang) + tenPV_(pv) + ': ' + lyDo);
  return {};
}

// ======================= HR: NHÂN SỰ =======================

function dsNhanSu_(_d, toi) {
  const tk = {};
  bang_('TaiKhoan').forEach(function (t) { tk[t.MaNV] = t.PhaiDoi ? 'tam' : 'co'; });
  const vt = {}, ten = {}, tenCham = {};
  nhanSu_().forEach(function (n) { ten[n.MaNV] = n.HoTen; });
  viTri_().forEach(function (v) { (vt[v.MaNV] = vt[v.MaNV] || []).push(v); });
  const xem = nhanSu_().filter(function (n) { return trongQuyen_(toi, n.DonViCongTac) || (vt[n.MaNV] || []).some(function (v) { return trongQuyen_(toi, v.DonVi); }); });
  const dv = toi.laTong ? duyNhat_(viTri_().map(function (v) { return v.DonVi; }).concat(nhanSu_().map(function (n) { return n.DonViCongTac; }))).filter(String).sort(soSanh_) : toi.dvHR;
  return { donVi: dv, laTong: toi.laTong, tenCham: tenCham, nguoi: xem.map(function (n) {
    return { ma: n.MaNV, hoTen: n.HoTen, tenDangNhap: n.TenDangNhap, email: n.Email, ngayVaoLam: n.NgayVaoLam,
      khoa: n.TrangThai === DA_KHOA, donVi: n.DonViCongTac, taiKhoan: tk[n.MaNV] || '', suaDuoc: quanLyDuoc_(toi, n),
      viTri: (vt[n.MaNV] || []).map(function (v) {
        if (v.NguoiCham) tenCham[v.NguoiCham] = ten[v.NguoiCham] || v.NguoiCham;
        const g = viTriGon_(v); g.suaDuoc = suaViTriDuoc_(toi, v); return g;
      }) };
  }) };
}
/** Vị trí HR và HR tổng chỉ HR tổng được gán, sửa, xóa */
function suaViTriDuoc_(toi, v) { return toi.laTong || trongQuyen_(toi, v.DonVi) && v.VaiTro !== VAI_TRO.HR && v.VaiTro !== VAI_TRO.HRT; }
function canSuaViTri_(toi, v) {
  canTrongQuyen_(toi, v.DonVi);
  if (!suaViTriDuoc_(toi, v)) throw new LoiApp('Vai trò HR chỉ do HR tổng gán hoặc thay đổi', 'CAM');
}
function viTriGon_(v) {
  return { khoa: khoaViTri_(v), donVi: v.DonVi, chucDanh: v.ChucDanh, vaiTro: v.VaiTro, loaiPhieu: v.LoaiPhieu, nguoiCham: v.NguoiCham, donViCham: v.DonViCham };
}

function luuNguoi_(d, toi) {
  const ten = ngan_(d.hoTen, 'Họ tên', 100, true), dn = chu_(d.tenDangNhap).toLowerCase(), em = chu_(d.email);
  const dv = ngan_(d.donVi, 'Đơn vị công tác', 100, true), ngay = chu_(d.ngayVaoLam);
  if (!/^[a-z0-9][a-z0-9._-]{1,29}$/.test(dn)) throw new LoiApp('Tên đăng nhập gồm 2 đến 30 chữ thường không dấu, số, dấu . _ -', 'SAI');
  if (em && !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(em)) throw new LoiApp('Email không hợp lệ', 'SAI');
  if (ngay) canNgay_(ngay);
  if (d.khoa && d.ma === toi.MaNV) throw new LoiApp('Bạn không thể tự khóa tài khoản của mình', 'SAI');
  canTrongQuyen_(toi, dv);
  const kq = khoa_(function () {
    xoaCache_();
    const ds = nhanSu_(), cu = d.ma ? ds.find(function (n) { return n.MaNV === d.ma; }) : null;
    if (d.ma && !cu) throw new LoiApp('Không tìm thấy nhân sự', 'KHONG_CO');
    if (cu) canQuanLy_(toi, cu);
    if (ds.some(function (n) { return n !== cu && n.TenDangNhap.toLowerCase() === dn; })) throw new LoiApp('Tên đăng nhập đã có người dùng', 'TRUNG');
    const ma = cu ? cu.MaNV : 'NV' + String(ds.reduce(function (m, n) { return Math.max(m, Number(n.MaNV.replace(/\D/g, '')) || 0); }, 0) + 1).padStart(3, '0');
    const o = { MaNV: ma, HoTen: antoan_(ten), TenDangNhap: dn, Email: antoan_(em), NgayVaoLam: ngay, TrangThai: d.khoa ? DA_KHOA : DANG_LAM, DonViCongTac: antoan_(dv) };
    if (cu) {
      capNhat_('NhanSu', cu._dong, o);
      if (cu.HoTen !== ten) viTri_().forEach(function (v) { if (v.MaNV === ma) capNhat_('ViTri', v._dong, { HoTen: antoan_(ten) }); });
    } else ghiThem_('NhanSu', [dongTheoTieuDe_('NhanSu', o)]);
    xoaCache_();
    const doi = cu ? ['HoTen', 'TenDangNhap', 'Email', 'NgayVaoLam', 'TrangThai', 'DonViCongTac'].filter(function (c) { return String(cu[c]) !== String(o[c]); }) : [];
    return { ma: ma, moi: !cu, doi: doi };
  });
  nhatKyGhi_(toi, kq.moi ? 'Thêm nhân sự' : 'Sửa nhân sự', kq.ma + ' ' + ten + (kq.doi.length ? ': ' + kq.doi.join(', ') : ''));
  return { ma: kq.ma };
}

/** d.khoaCu: khóa vị trí đang sửa (bỏ trống khi thêm mới) */
function luuViTri_(d, toi) {
  const v = { MaNV: chu_(d.ma), DonVi: ngan_(d.donVi, 'Đơn vị', 100, true), ChucDanh: ngan_(d.chucDanh, 'Chức danh', 100, true),
    VaiTro: chu_(d.vaiTro), LoaiPhieu: chu_(d.loaiPhieu), NguoiCham: chu_(d.nguoiCham), DonViCham: ngan_(d.donViCham, 'Đơn vị chấm', 100, false) };
  if ([VAI_TRO.NV, VAI_TRO.TDV, VAI_TRO.HR, VAI_TRO.HRT].indexOf(v.VaiTro) < 0) throw new LoiApp('Vai trò không hợp lệ', 'SAI');
  if (LOAI_PHIEU.indexOf(v.LoaiPhieu) < 0) throw new LoiApp('Loại phiếu không hợp lệ', 'SAI');
  if (!v.NguoiCham) v.DonViCham = '';
  canSuaViTri_(toi, v);
  const ten = khoa_(function () {
    xoaCache_();
    const n = nhanSu_().find(function (x) { return x.MaNV === v.MaNV; });
    if (!n) throw new LoiApp('Không tìm thấy nhân sự', 'KHONG_CO');
    if (v.NguoiCham && !dangLam_()[v.NguoiCham]) throw new LoiApp('Người chấm không tồn tại hoặc đã bị khóa', 'SAI');
    const ds = viTri_(), k = khoaViTri_(v);
    const cu = d.khoaCu ? ds.find(function (x) { return khoaViTri_(x) === d.khoaCu && x.MaNV === v.MaNV; }) : null;
    if (d.khoaCu && !cu) throw new LoiApp('Không tìm thấy vị trí', 'KHONG_CO');
    if (cu) canSuaViTri_(toi, cu); else if (!trongQuyen_(toi, n.DonViCongTac)) throw new LoiApp('Người này thuộc ' + n.DonViCongTac + '. Vui lòng nhờ HR tổng thêm vị trí kiêm nhiệm.', 'CAM');
    if (!toi.laTong && v.NguoiCham && !(cu && cu.NguoiCham === v.NguoiCham) && !trongQuyen_(toi, nguoi_(v.NguoiCham).DonViCongTac))
      throw new LoiApp('Người chấm ở đơn vị khác chỉ do HR tổng đặt', 'CAM');
    if (ds.some(function (x) { return x !== cu && khoaViTri_(x) === k; })) throw new LoiApp('Người này đã có vị trí với đơn vị và loại phiếu đó', 'TRUNG');
    if (cu && khoaViTri_(cu) !== k) canKhongCoPhieuMo_(cu);
    if (cu && cu.VaiTro === VAI_TRO.HRT && v.VaiTro !== VAI_TRO.HRT) canConHR_(cu);
    v.HoTen = n.HoTen;
    const o = {};
    COT.ViTri.forEach(function (c) { o[c] = antoan_(v[c]); });
    if (cu) capNhat_('ViTri', cu._dong, o); else ghiThem_('ViTri', [dongTheoTieuDe_('ViTri', o)]);
    xoaCache_();
    return n.HoTen;
  });
  nhatKyGhi_(toi, d.khoaCu ? 'Sửa vị trí' : 'Thêm vị trí', ten + ': ' + [v.DonVi, v.ChucDanh, v.VaiTro, v.LoaiPhieu, v.NguoiCham && 'chấm bởi ' + v.NguoiCham].filter(String).join(', '));
  return {};
}

function xoaViTri_(d, toi) {
  const v = khoa_(function () {
    xoaCache_();
    const x = viTri_().find(function (y) { return khoaViTri_(y) === chu_(d.khoa); });
    if (!x) throw new LoiApp('Không tìm thấy vị trí', 'KHONG_CO');
    canSuaViTri_(toi, x);
    canKhongCoPhieuMo_(x);
    if (x.VaiTro === VAI_TRO.HRT) canConHR_(x);
    tab_('ViTri').deleteRow(x._dong);
    xoaCache_();
    return x;
  });
  nhatKyGhi_(toi, 'Xóa vị trí', v.HoTen + ': ' + [v.DonVi, v.ChucDanh, v.LoaiPhieu].join(', '));
  return {};
}
function canKhongCoPhieuMo_(v) {
  const k = khoaViTri_(v), mo = thangMo_(v.DonVi);
  if (phieu_().some(function (p) { return khoaViTri_(p) === k && mo.indexOf(p.Thang) >= 0; }))
    throw new LoiApp('Vị trí này đã có phiếu ở tháng chưa khóa sổ. Hãy khóa sổ tháng đó trước.', 'CO_PHIEU');
}
function canConHR_(bo) {
  const con = dangLam_();
  if (!viTri_().some(function (x) { return x !== bo && x.VaiTro === VAI_TRO.HRT && con[x.MaNV]; })) throw new LoiApp('Phải còn ít nhất một HR tổng', 'SAI');
}

function datLaiMatKhau_(d, toi) {
  const n = nhanSu_().find(function (x) { return x.MaNV === chu_(d.ma); });
  if (!n) throw new LoiApp('Không tìm thấy nhân sự', 'KHONG_CO');
  canQuanLy_(toi, n);
  if (!n.TenDangNhap) throw new LoiApp('Người này chưa có tên đăng nhập', 'SAI');
  datMatKhau_(n.MaNV, '');
  CacheService.getScriptCache().remove('sai:' + bamNgan_(n.TenDangNhap.toLowerCase()));
  nhatKyGhi_(toi, 'Đặt lại mật khẩu', n.MaNV + ' ' + n.HoTen);
  return { tenDangNhap: n.TenDangNhap };
}

// ======================= HR: BÁO CÁO, NHẬT KÝ =======================

function baoCao_(d, toi) {
  const thang = canThang_(d.thang), pv = phamVi_(d, toi);
  return { ky: kyGon_(ky_(thang, pv)), phamVi: pv, dsPhamVi: dsPhamVi_(toi),
    dong: phieu_().filter(function (p) { return p.Thang === thang && (!pv || p.DonVi === pv); }).map(phieuGon_) };
}
/** HR đơn vị chỉ xem việc do người của đơn vị mình làm */
function nhatKy_(_d, toi) {
  const sh = tab_('NhatKy'), n = sh.getLastRow() - 1, cua = {};
  if (n < 1) return [];
  if (!toi.laTong) nhanSu_().forEach(function (x) { if (trongQuyen_(toi, x.DonViCongTac)) cua[x.MaNV] = true; });
  const lay = Math.min(toi.laTong ? 300 : 5000, n);
  return sh.getRange(n - lay + 2, 1, lay, COT.NhatKy.length).getDisplayValues().reverse()
    .filter(function (r) { return toi.laTong || cua[r[1]]; }).slice(0, 300)
    .map(function (r) { return { luc: r[0], hoTen: r[2], viec: r[3], chiTiet: r[4] }; });
}

// ======================= HR: KẾT THÚC NĂM =======================
// Chỉ dọn phiếu và nhật ký của năm đó. Nhân sự, tài khoản, vị trí, kỳ đã khóa không bị đụng tới.

function canNam_(x) {
  const y = Number(x);
  if (!(y >= 2026 && y <= 2100) || y !== Math.floor(y)) throw new LoiApp('Năm không hợp lệ', 'SAI');
  return y;
}
function dongCuaNam_(ten, y) {
  const cot = ten === 'Phieu' ? 'Thang' : 'ThoiGian';
  return bang_(ten).filter(function (r) { return String(r[cot]).slice(0, 4) === String(y); });
}
function dauVan_(ds, cot) {
  return bamNgan_(ds.map(function (r) { return cot.map(function (c) { return String(r[c]); }).join('\u0001'); }).sort().join('\u0002'));
}
function namXem_(d) {
  const y = canNam_(d.nam), ps = dongCuaNam_('Phieu', y), nk = dongCuaNam_('NhatKy', y);
  const chuaKhoa = [];
  const t = thangNay_();
  for (let m = 1; m <= 12; m++) {
    const th = y + '-' + String(m).padStart(2, '0');
    const co = ps.some(function (p) { return p.Thang === th; });
    if ((co || m === 12) && !ky_(th, '').khoa) chuaKhoa.push(th);
  }
  const s = JSON.parse(PropertiesService.getScriptProperties().getProperty('SAO_LUU_' + y) || 'null');
  const khop = !!s && s.soPhieu === ps.length && s.dauPhieu === dauVan_(ps, COT.Phieu);
  return { nam: y, soPhieu: ps.length, soNhatKy: nk.length, chuaKhoa: chuaKhoa, daHetNam: t > y + '-12' || (t === y + '-12' && !chuaKhoa.length),
    choDuyet: ps.filter(function (p) { return p.TrangThai === TT.CHO; }).length,
    saoLuu: s ? { ten: s.ten, link: s.link, luc: s.luc, soPhieu: s.soPhieu, soNhatKy: s.soNhatKy, khop: khop, daDon: !!s.daDon } : null };
}

function namSaoLuu_(d, toi) {
  const y = canNam_(d.nam), tt = namXem_({ nam: y });
  if (!tt.daHetNam || tt.chuaKhoa.length) throw new LoiApp('Cần khóa sổ đủ các tháng của năm ' + y + ' trước', 'CHUA_KHOA');
  if (tt.saoLuu && tt.saoLuu.daDon) throw new LoiApp('Năm ' + y + ' đã dọn xong', 'SAI');
  if (!tt.soPhieu) throw new LoiApp('Năm ' + y + ' không có phiếu nào', 'SAI');
  return khoa_(function () {
    const ten = 'DanhGia_' + y, f = SpreadsheetApp.create(ten);
    const chep = {};
    ['Phieu', 'NhatKy'].forEach(function (t, i) {
      const ds = dongCuaNam_(t, y), cot = COT[t];
      const sh = i ? f.insertSheet(t) : f.getSheets()[0].setName(t);
      damBao_(sh, ds.length + 1, cot.length);
      const v = [cot].concat(ds.map(function (r) { return cot.map(function (c) { return antoan_(r[c]); }); }));
      const f1 = dinhDang_(t);
      sh.getRange(1, 1, v.length, cot.length).setNumberFormats(v.map(function () { return f1; })).setValues(v);
      sh.setFrozenRows(1);
      chep[t] = { goc: ds, sh: sh };
    });
    SpreadsheetApp.flush();
    // Đọc lại bản sao từ file mới rồi so từng ô với bản gốc
    ['Phieu', 'NhatKy'].forEach(function (t) {
      const doc = docBang_(chep[t].sh, t);
      if (doc.length !== chep[t].goc.length || dauVan_(doc, COT[t]) !== dauVan_(chep[t].goc, COT[t]))
        throw new LoiApp('Bản sao không khớp bản gốc. Chưa xóa gì, vui lòng sao lưu lại.', 'LECH');
    });
    const s = { ten: ten, link: f.getUrl(), luc: bayGio_(), soPhieu: chep.Phieu.goc.length, soNhatKy: chep.NhatKy.goc.length,
      dauPhieu: dauVan_(chep.Phieu.goc, COT.Phieu), dongNhatKy: chep.NhatKy.goc.length };
    PropertiesService.getScriptProperties().setProperty('SAO_LUU_' + y, JSON.stringify(s));
    nhatKyGhi_(toi, 'Sao lưu năm', y + ': ' + s.soPhieu + ' phiếu');
    return namXem_({ nam: y });
  });
}

function namDon_(d, toi) {
  const y = canNam_(d.nam);
  if (chu_(d.xacNhan).toUpperCase() !== 'DON ' + y) throw new LoiApp('Vui lòng nhập đúng DON ' + y, 'SAI');
  return khoa_(function () {
    const tt = namXem_({ nam: y });
    if (!tt.saoLuu || !tt.saoLuu.khop || tt.saoLuu.daDon) throw new LoiApp('Dữ liệu chưa khớp bản sao lưu. Vui lòng sao lưu lại trước khi dọn.', 'LECH');
    if (tt.chuaKhoa.length) throw new LoiApp('Còn tháng chưa khóa sổ', 'CHUA_KHOA');
    const pr = PropertiesService.getScriptProperties(), s = JSON.parse(pr.getProperty('SAO_LUU_' + y));
    // Nhật ký chỉ ghi thêm ở cuối: xóa đúng số dòng đã sao lưu, dòng phát sinh sau đó được giữ lại
    xoaDong_('Phieu', dongCuaNam_('Phieu', y).map(function (r) { return r._dong; }));
    xoaDong_('NhatKy', dongCuaNam_('NhatKy', y).slice(0, s.dongNhatKy).map(function (r) { return r._dong; }));
    s.daDon = bayGio_();
    pr.setProperty('SAO_LUU_' + y, JSON.stringify(s));
    nhatKyGhi_(toi, 'Dọn dữ liệu năm', y + ': ' + s.soPhieu + ' phiếu, ' + s.soNhatKy + ' dòng nhật ký');
    return namXem_({ nam: y });
  });
}

/** Xóa các dòng (số dòng tăng dần) theo từng đoạn liền nhau, từ dưới lên. */
function xoaDong_(ten, dong) {
  const sh = tab_(ten);
  let i = dong.length - 1;
  while (i >= 0) {
    let j = i;
    while (j > 0 && dong[j - 1] === dong[j] - 1) j--;
    if (sh.getMaxRows() - (i - j + 1) < 2) sh.insertRowsAfter(sh.getMaxRows(), 2);
    sh.deleteRows(dong[j], i - j + 1);
    i = j - 1;
  }
  SpreadsheetApp.flush();
  delete NHO[ten];
}

// ======================= NGHỈ PHÉP =======================
// Năm học 01/7 - 30/6. Nhân viên tạo đơn -> Trưởng đơn vị công tác duyệt -> HR xác nhận.
// Ngày luôn viết dạng YYYY-MM-DD nên so sánh được như chữ.

const NP = { CHO: 'CHO_DUYET', DUYET: 'DA_DUYET', TU_CHOI: 'TU_CHOI', XAC_NHAN: 'DA_XAC_NHAN', TRA_LAI: 'HR_TRA_LAI', DA_TRA: 'DA_TRA_PHEP', HUY: 'DA_HUY' };
const NP_DA_DUNG = [NP.DUYET, NP.XAC_NHAN];          // đã trừ vào phép
const NP_TAM_GIU = [NP.CHO, NP.TRA_LAI];             // giữ chỗ, chưa trừ
const NP_BO = [NP.TU_CHOI, NP.DA_TRA, NP.HUY];       // không tính
const TEN_BUOI = { SANG: 'buổi sáng', CHIEU: 'buổi chiều' };

function npChinhThuc_() { return PropertiesService.getScriptProperties().getProperty('NGHI_PHEP_CHINH_THUC') === 'x'; }
function utc_(iso) { return new Date(iso + 'T00:00:00Z'); }
function congNgay_(iso, n) { const d = utc_(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function namHoc_(iso) { const y = Number(iso.slice(0, 4)); return Number(iso.slice(5, 7)) >= 7 ? y : y - 1; }
function tuNam_(y) { return y + '-07-01'; }
function denNam_(y) { return (y + 1) + '-06-30'; }
function tenNamHoc_(y) { return y + '-' + (y + 1); }
function soViet_(n) { return String(n).replace('.', ','); }

/** Thâm niên tính đến hôm nay; 12 ngày + 1 ngày cho mỗi đủ 5 năm */
function thamNien_(vao) {
  if (!/^\d{4}-\d\d-\d\d$/.test(vao)) return 0;
  const h = homNay_();
  return Math.max(0, Number(h.slice(0, 4)) - Number(vao.slice(0, 4)) - (h.slice(5) < vao.slice(5) ? 1 : 0));
}
function phepNam_(n) { return 12 + Math.floor(thamNien_(n.NgayVaoLam) / 5); }

function laNgayLe_(iso) { return bang_('NgayNghi').some(function (x) { return x.Loai === 'LE' && x.TuNgay <= iso && iso <= x.DenNgay; }); }
function laCuoiTuan_(iso) { const w = utc_(iso).getUTCDay(); return w === 0 || w === 6; }
function ngayLam_(tu, den) {
  let n = 0;
  for (let d = tu; d <= den; d = congNgay_(d, 1)) if (!laCuoiTuan_(d) && !laNgayLe_(d)) n++;
  return n;
}
function kyHe_(nam) { return bang_('NgayNghi').filter(function (x) { return x.Loai === 'HE' && Number(x.NamHoc) === nam; }); }
function tranKyHe_(tu, den) { return bang_('NgayNghi').find(function (x) { return x.Loai === 'HE' && tu <= x.DenNgay && den >= x.TuNgay; }); }
/** Theo kỳ nghỉ hè: có phiếu GV, trừ trợ giảng và nghiên cứu viên */
function laGiangVien_(maNV) {
  return viTri_().some(function (v) { return v.MaNV === maNV && v.LoaiPhieu === 'GV' && !/trợ giảng|nghiên cứu viên/i.test(v.ChucDanh); });
}

function quyPhep_(n, nam) {
  const q = { nam: nam, tieuChuan: phepNam_(n), daDung: 0, dangCho: 0, buHe: 0, thamNien: thamNien_(n.NgayVaoLam) };
  bang_('DonNghi').forEach(function (d) {
    if (d.MaNV !== n.MaNV || namHoc_(d.TuNgay) !== nam) return;
    const dung = NP_DA_DUNG.indexOf(d.TrangThai) >= 0, giu = NP_TAM_GIU.indexOf(d.TrangThai) >= 0;
    if (d.Loai === 'BU_HE') { if (dung || giu) q.buHe += d.SoNgay; }
    else if (dung) q.daDung += d.SoNgay;
    else if (giu) q.dangCho += d.SoNgay;
  });
  q.conLai = q.tieuChuan - q.daDung;
  return q;
}

/** Người duyệt đơn của n. Mảng rỗng = tự duyệt; null = đơn vị chưa có trưởng. */
function aiDuyetPhep_(n) {
  const con = dangLam_();
  const truong = function (dv) {
    return duyNhat_(viTri_().filter(function (v) { return v.DonVi === dv && v.VaiTro === VAI_TRO.TDV && con[v.MaNV]; }).map(function (v) { return v.MaNV; }));
  };
  const t = truong(n.DonViCongTac);
  if (!t.length) return null;
  if (t.indexOf(n.MaNV) < 0) return t;
  const cao = truong(CAP_CAO);
  return cao.indexOf(n.MaNV) >= 0 ? [] : cao;
}
function duyetDuocPhep_(d, toi) {
  const n = nhanSu_().find(function (x) { return x.MaNV === d.MaNV; });
  return !!n && d.MaNV !== toi.MaNV && (aiDuyetPhep_(n) || []).indexOf(toi.MaNV) >= 0;
}

function donGon_(d) {
  const ten = function (m) { const n = nhanSu_().find(function (x) { return x.MaNV === m; }); return n ? n.HoTen : m; };
  return { id: d.ID, ma: d.MaNV, hoTen: d.HoTen, donVi: d.DonVi, tu: d.TuNgay, den: d.DenNgay, soNgay: d.SoNgay, buoi: d.Buoi, loai: d.Loai,
    lyDo: d.LyDo, dinhKem: d.DinhKem, trangThai: d.TrangThai, nguoiDuyet: ten(d.NguoiDuyet), ghiChuDuyet: d.GhiChuDuyet,
    nguoiXacNhan: ten(d.NguoiXacNhan), ghiChuHR: d.GhiChuHR, taoLuc: d.TaoLuc, traPhep: d.TraPhep ? JSON.parse(d.TraPhep) : null,
    lichSu: d.LichSu ? JSON.parse(d.LichSu) : [] };
}
function traDangCho_(d) { return !!d.TraPhep && JSON.parse(d.TraPhep).tt === 'CHO'; }
function moiTao_(a, b) { return a.TaoLuc < b.TaoLuc ? 1 : a.TaoLuc > b.TaoLuc ? -1 : 0; }

/** Tóm tắt cho trang chủ; null nếu chưa cài tab nghỉ phép */
function npTomTat_(toi) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName('DonNghi') || !ss.getSheetByName('NgayNghi')) return null;
  const ds = bang_('DonNghi');
  return { quy: quyPhep_(nguoi_(toi.MaNV), namHoc_(homNay_())), chinhThuc: npChinhThuc_(),
    choDuyet: ds.filter(function (d) { return d.TrangThai === NP.CHO && duyetDuocPhep_(d, toi); }).length,
    choHR: toi.laHR ? ds.filter(function (d) { return (d.TrangThai === NP.DUYET || traDangCho_(d)) && hrPhuTrach_(d.MaNV, donViCua_(d)).indexOf(toi.MaNV) >= 0; }).length : 0 };
}
/** Đơn vị hiện tại của người làm đơn; HR của đơn vị này xử lý đơn */
function donViCua_(d) { const n = nhanSu_().find(function (x) { return x.MaNV === d.MaNV; }); return n ? n.DonViCongTac : d.DonVi; }
/** HR xử lý được đơn này: đúng đơn vị và không phải đơn của chính mình */
function hrXuLyDuoc_(d, toi) { return toi.laHR && d.MaNV !== toi.MaNV && trongQuyen_(toi, donViCua_(d)); }
function canHRXuLy_(d, toi) {
  if (d.MaNV === toi.MaNV) throw new LoiApp('Không thể tự xử lý đơn của mình. HR tổng sẽ xử lý đơn này.', 'CAM');
  canTrongQuyen_(toi, donViCua_(d));
}
const KHONG_HR = 'Không có HR khác nên ghi nhận theo trưởng đơn vị';
function nguoi_(ma) {
  const n = nhanSu_().find(function (x) { return x.MaNV === ma; });
  if (!n) throw new LoiApp('Không tìm thấy nhân sự', 'KHONG_CO');
  return n;
}
function canNamHoc_(x) {
  const y = x === undefined || x === '' || x === null ? namHoc_(homNay_()) : Number(x);
  if (!(y >= 2020 && y <= 2100) || y !== Math.floor(y)) throw new LoiApp('Năm học không hợp lệ', 'SAI');
  return y;
}

function npTrang_(d, toi) {
  const nam = canNamHoc_(d.nam), n = nguoi_(toi.MaNV), duyet = aiDuyetPhep_(n);
  return { quy: quyPhep_(n, nam), namNay: namHoc_(homNay_()), homNay: homNay_(), laGV: laGiangVien_(toi.MaNV), chinhThuc: npChinhThuc_(),
    nguoiDuyet: duyet && duyet.map(function (m) { return nguoi_(m).HoTen; }),
    ngayNghi: bang_('NgayNghi').map(ngayNghiGon_),
    don: bang_('DonNghi').filter(function (x) { return x.MaNV === toi.MaNV && namHoc_(x.TuNgay) === nam; }).sort(moiTao_).map(donGon_) };
}

function buocLichSu_(toi, tt, ghiChu) { return { luc: bayGio_(), tt: tt, ten: toi.HoTen, gc: ghiChu || '' }; }

function npTao_(d, toi) {
  const n = nguoi_(toi.MaNV), tu = canNgay_(d.tuNgay), den = canNgay_(d.denNgay);
  const lyDo = vanBan_(d.lyDo, 'Lý do', true), kem = chu_(d.dinhKem).slice(0, 500);
  const buoi = TEN_BUOI[d.buoi] ? d.buoi : '', bu = d.loai === 'BU_HE';
  if (kem && !/^https:\/\/\S+$/.test(kem)) throw new LoiApp('Link đính kèm phải bắt đầu bằng https://', 'SAI');
  if (tu > den) throw new LoiApp('Ngày bắt đầu sau ngày kết thúc', 'SAI');
  const nam = namHoc_(tu);
  if (namHoc_(den) !== nam) throw new LoiApp('Đơn không được vượt qua ngày ' + ngayViet_(denNam_(nam)) + ' (hết năm học ' + tenNamHoc_(nam) + '). Vui lòng tách thành 2 đơn.', 'SAI');
  const duyet = aiDuyetPhep_(n);
  if (!duyet) throw new LoiApp(n.DonViCongTac + ' chưa có trưởng đơn vị. Vui lòng liên hệ HR.', 'SAI');

  const gv = laGiangVien_(n.MaNV), he = kyHe_(nam), tran = tranKyHe_(tu, den);
  let toiDaBu = 0;
  if (bu) {
    if (!gv) throw new LoiApp('Chỉ giảng viên mới đăng ký nghỉ bù hè', 'SAI');
    if (!he.length) throw new LoiApp('Chưa có lịch nghỉ hè năm học ' + tenNamHoc_(nam) + '. Vui lòng liên hệ HR.', 'SAI');
    const thang6 = (nam + 1) + '-06';
    if (tu.slice(0, 7) !== thang6 || den.slice(0, 7) !== thang6) throw new LoiApp('Nghỉ bù hè chỉ đăng ký trong tháng 6/' + (nam + 1), 'SAI');
    if (tran) throw new LoiApp('Ngày nghỉ bù phải nằm ngoài thời gian nghỉ hè', 'SAI');
    he.forEach(function (h) { toiDaBu += ngayLam_(h.TuNgay, h.DenNgay); });
  } else if (gv && tran) {
    throw new LoiApp('Khoảng thời gian này thuộc kỳ nghỉ hè (' + ngayViet_(tran.TuNgay) + ' đến ' + ngayViet_(tran.DenNgay) + '). Giảng viên không cần tạo đơn.', 'SAI');
  }
  if (buoi && tu !== den) throw new LoiApp('Nghỉ nửa ngày chỉ áp dụng cho một ngày', 'SAI');
  const soNgay = buoi ? (ngayLam_(tu, tu) ? 0.5 : 0) : ngayLam_(tu, den);
  if (!soNgay) throw new LoiApp('Không có ngày làm việc nào (cuối tuần và ngày lễ không tính)', 'SAI');

  const tuDuyet = !duyet.length, coHR = hrPhuTrach_(n.MaNV, n.DonViCongTac).length > 0, ttDuyet = coHR ? NP.DUYET : NP.XAC_NHAN;
  const don = khoa_(function () {
    const q = quyPhep_(n, nam);
    if (bu) {
      const con = toiDaBu - q.buHe;
      if (soNgay > con) throw new LoiApp('Vượt số ngày nghỉ bù hè. Bạn còn được nghỉ bù ' + soViet_(Math.max(0, con)) + ' ngày.', 'SAI');
    } else {
      const con = q.conLai - q.dangCho;
      if (soNgay > con) throw new LoiApp('Vượt số ngày phép của năm học ' + tenNamHoc_(nam) + '. Bạn còn ' + soViet_(Math.max(0, con)) + ' ngày' +
        (q.dangCho ? ' (đã trừ ' + soViet_(q.dangCho) + ' ngày đang chờ duyệt)' : '') + '.', 'SAI');
    }
    const trung = bang_('DonNghi').some(function (x) {
      return x.MaNV === n.MaNV && NP_BO.indexOf(x.TrangThai) < 0 && tu <= x.DenNgay && den >= x.TuNgay && !(buoi && x.Buoi && x.Buoi !== buoi);
    });
    if (trung) throw new LoiApp('Trùng ngày với một đơn đã có', 'TRUNG');
    const ls = [buocLichSu_(toi, NP.CHO, 'Tạo đơn')], luc = bayGio_();
    if (tuDuyet) ls.push(buocLichSu_(toi, NP.DUYET, 'Tự duyệt khi tạo đơn'));
    if (tuDuyet && !coHR) ls.push(buocLichSu_(toi, NP.XAC_NHAN, KHONG_HR));
    let id;
    do { id = 'NP' + luc.slice(2, 10).replace(/-/g, '') + ngauNhien_().slice(0, 4).toUpperCase(); } while (bang_('DonNghi').some(function (x) { return x.ID === id; }));
    const o = { ID: id, MaNV: n.MaNV, HoTen: antoan_(n.HoTen), DonVi: antoan_(n.DonViCongTac), TuNgay: tu, DenNgay: den, SoNgay: soNgay,
      Buoi: buoi, Loai: bu ? 'BU_HE' : 'PHEP', LyDo: antoan_(lyDo), DinhKem: kem, TrangThai: tuDuyet ? ttDuyet : NP.CHO, NguoiDuyet: tuDuyet ? n.MaNV : '',
      GhiChuDuyet: tuDuyet ? 'Tự duyệt khi tạo đơn' : '', NguoiXacNhan: '', GhiChuHR: '', TaoLuc: luc, CapNhat: luc, TraPhep: '', LichSu: JSON.stringify(ls) };
    ghiThem_('DonNghi', [COT.DonNghi.map(function (c) { return o[c]; })]);
    return o;
  });
  nhatKyGhi_(toi, 'Tạo đơn nghỉ', moTaDon_(don));
  if (tuDuyet) { if (coHR) thuHR_('Chờ xác nhận: ' + n.HoTen, 'Có đơn nghỉ đã được duyệt, chờ HR xác nhận.', don); thuKiemNhiem_(n, don); }
  else thu_(duyet, 'Chờ bạn duyệt: ' + n.HoTen, n.HoTen + ' xin nghỉ ' + moTaDon_(don) + '. Đơn đang chờ bạn duyệt.', don, 'duyet');
  return { soNgay: soNgay, tuDuyet: tuDuyet };
}

function moTaDon_(d) {
  return soViet_(d.SoNgay) + ' ngày, ' + (d.TuNgay === d.DenNgay ? 'ngày ' + ngayViet_(d.TuNgay) : 'từ ' + ngayViet_(d.TuNgay) + ' đến ' + ngayViet_(d.DenNgay)) +
    (d.Buoi ? ' (' + TEN_BUOI[d.Buoi] + ')' : '') + (d.Loai === 'BU_HE' ? ', nghỉ bù hè' : '');
}

/** Sửa một đơn trong khóa: f(đơn) trả về các cột cần ghi; tự thêm lịch sử */
function suaDon_(id, toi, f) {
  return khoa_(function () {
    const d = bang_('DonNghi').find(function (x) { return x.ID === chu_(id); });
    if (!d) throw new LoiApp('Không tìm thấy đơn', 'KHONG_CO');
    const k = f(d), ls = d.LichSu ? JSON.parse(d.LichSu) : [];
    ls.push(buocLichSu_(toi, k.buoc, k.ghiChu));
    const o = {};
    Object.keys(k.cot).forEach(function (c) { o[c] = antoan_(k.cot[c]); });
    o.LichSu = JSON.stringify(ls); o.CapNhat = bayGio_();
    capNhat_('DonNghi', d._dong, o);
    return d;
  });
}
function canTrangThai_(d, ds) { if (ds.indexOf(d.TrangThai) < 0) throw new LoiApp('Đơn đã được xử lý trước đó. Vui lòng tải lại trang.', 'DA_DOI'); }

function npHuy_(d, toi) {
  const x = suaDon_(d.id, toi, function (x) {
    if (x.MaNV !== toi.MaNV) throw new LoiApp('Đây không phải đơn của bạn', 'CAM');
    canTrangThai_(x, NP_TAM_GIU);
    return { buoc: NP.HUY, ghiChu: 'Người làm đơn tự hủy', cot: { TrangThai: NP.HUY } };
  });
  nhatKyGhi_(toi, 'Hủy đơn nghỉ', moTaDon_(x));
  return {};
}

function npDsDuyet_(_d, toi) {
  const ds = bang_('DonNghi').filter(function (x) { return x.TrangThai === NP.CHO ? duyetDuocPhep_(x, toi) : x.NguoiDuyet === toi.MaNV && x.MaNV !== toi.MaNV; }).sort(moiTao_);
  const gon = function (x) {
    const g = donGon_(x), nam = namHoc_(x.TuNgay);
    g.quy = quyPhep_(nguoi_(x.MaNV), nam);
    g.cung = bang_('DonNghi').filter(function (y) { return y.MaNV === x.MaNV && namHoc_(y.TuNgay) === nam && [NP.TU_CHOI, NP.HUY].indexOf(y.TrangThai) < 0; })
      .map(function (y) { return { id: y.ID, tu: y.TuNgay, den: y.DenNgay, buoi: y.Buoi, soNgay: y.SoNgay, trangThai: y.TrangThai }; });
    return g;
  };
  return { cho: ds.filter(function (x) { return x.TrangThai === NP.CHO; }).map(gon),
    xong: ds.filter(function (x) { return x.TrangThai !== NP.CHO; }).slice(0, 200).map(gon), chinhThuc: npChinhThuc_() };
}

/** Trưởng đơn vị duyệt; HR duyệt thay được (trừ đơn của chính mình) */
function npDuyet_(d, toi) {
  const ok = d.dongY === true, gc = vanBan_(d.ghiChu, 'Lý do từ chối', !ok);
  let coHR = true;
  const x = suaDon_(d.id, toi, function (x) {
    if (!duyetDuocPhep_(x, toi) && !hrXuLyDuoc_(x, toi)) throw new LoiApp('Bạn không phải người duyệt đơn này', 'CAM');
    canTrangThai_(x, [NP.CHO]);
    coHR = hrPhuTrach_(x.MaNV, donViCua_(x)).length > 0;
    const tt = !ok ? NP.TU_CHOI : coHR ? NP.DUYET : NP.XAC_NHAN;
    return { buoc: tt, ghiChu: ok && !coHR ? [gc, KHONG_HR].filter(String).join('. ') : gc, cot: { TrangThai: tt, NguoiDuyet: toi.MaNV, GhiChuDuyet: gc } };
  });
  nhatKyGhi_(toi, ok ? 'Duyệt đơn nghỉ' : 'Từ chối đơn nghỉ', x.HoTen + ', ' + moTaDon_(x));
  const n = nguoi_(x.MaNV);
  if (ok) {
    thu_([x.MaNV], 'Đơn nghỉ đã được duyệt', 'Đơn nghỉ của bạn đã được ' + toi.HoTen + ' duyệt' + (coHR ? ', đang chờ HR xác nhận.' : '.') + (gc ? '\nGhi chú: ' + gc : ''), x, 'cua_toi');
    if (coHR) thuHR_('Chờ xác nhận: ' + n.HoTen, toi.HoTen + ' đã duyệt đơn nghỉ này, chờ HR xác nhận.', x); thuKiemNhiem_(n, x);
  }
  else thu_([x.MaNV], 'Đơn nghỉ không được duyệt', 'Đơn nghỉ của bạn không được duyệt.\nLý do: ' + gc, x, 'cua_toi');
  return {};
}

function npXacNhan_(d, toi) {
  const ok = d.dongY === true, gc = vanBan_(d.ghiChu, 'Lý do trả lại', !ok);
  const x = suaDon_(d.id, toi, function (x) {
    canHRXuLy_(x, toi);
    canTrangThai_(x, ok ? [NP.DUYET, NP.TRA_LAI] : [NP.DUYET]);
    const tt = ok ? NP.XAC_NHAN : NP.TRA_LAI;
    return { buoc: tt, ghiChu: gc, cot: { TrangThai: tt, NguoiXacNhan: toi.MaNV, GhiChuHR: gc } };
  });
  nhatKyGhi_(toi, ok ? 'Xác nhận đơn nghỉ' : 'Trả lại đơn nghỉ', x.HoTen + ', ' + moTaDon_(x));
  thu_([x.MaNV], ok ? 'Đơn nghỉ đã được xác nhận' : 'HR trả lại đơn nghỉ', 'Đơn nghỉ của bạn ' + (ok ? 'đã được HR xác nhận.' : 'bị HR trả lại.') + (gc ? '\nGhi chú: ' + gc : ''), x, 'cua_toi');
  return {};
}

/** kieu: TOAN_BO | MOT_PHAN | NUA_NGAY. Chỉ trả được trước ngày bắt đầu nghỉ. */
function npTra_(d, toi) {
  const lyDo = vanBan_(d.lyDo, 'Lý do trả phép', true);
  let so = 0, coHR = true;
  const x = suaDon_(d.id, toi, function (x) {
    if (x.MaNV !== toi.MaNV) throw new LoiApp('Đây không phải đơn của bạn', 'CAM');
    canTrangThai_(x, NP_DA_DUNG);
    if (traDangCho_(x)) throw new LoiApp('Đơn này đang có yêu cầu trả phép chờ HR', 'SAI');
    if (x.TuNgay <= homNay_()) throw new LoiApp('Chỉ trả phép được trước ngày bắt đầu nghỉ (' + ngayViet_(x.TuNgay) + ')', 'SAI');
    if (d.kieu === 'TOAN_BO') so = x.SoNgay;
    else if (d.kieu === 'NUA_NGAY') {
      if (x.SoNgay < 1) throw new LoiApp('Đơn nửa ngày chỉ trả được toàn bộ', 'SAI');
      if (!TEN_BUOI[d.buoi]) throw new LoiApp('Vui lòng chọn buổi muốn trả', 'SAI');
      so = 0.5;
    } else if (d.kieu === 'MOT_PHAN') {
      so = Number(d.soNgay);
      if (!(so > 0 && so < x.SoNgay) || so * 2 !== Math.round(so * 2)) throw new LoiApp('Số ngày trả phải lớn hơn 0, nhỏ hơn ' + soViet_(x.SoNgay) + ' và chẵn nửa ngày', 'SAI');
    } else throw new LoiApp('Vui lòng chọn cách trả phép', 'SAI');
    const t = { tt: 'CHO', kieu: d.kieu, soNgay: so, buoi: d.kieu === 'NUA_NGAY' ? d.buoi : '', lyDo: lyDo, luc: bayGio_() };
    coHR = hrPhuTrach_(x.MaNV, donViCua_(x)).length > 0;
    if (!coHR) {
      t.tt = 'DONG_Y'; t.ghiChu = 'Không có HR khác nên hoàn phép ngay';
      const cot = { TraPhep: JSON.stringify(t) };
      if (d.kieu === 'TOAN_BO') cot.TrangThai = NP.DA_TRA; else cot.SoNgay = x.SoNgay - so;
      return { buoc: 'DONG_Y_TRA', ghiChu: 'Trả ' + soViet_(so) + ' ngày: ' + lyDo, cot: cot };
    }
    return { buoc: 'XIN_TRA', ghiChu: 'Xin trả ' + soViet_(so) + ' ngày: ' + lyDo, cot: { TraPhep: JSON.stringify(t) } };
  });
  nhatKyGhi_(toi, 'Xin trả phép', soViet_(so) + ' ngày, đơn ' + moTaDon_(x));
  if (!coHR) { thu_(aiDuyetPhep_(nguoi_(x.MaNV)) || [], 'Để biết: ' + x.HoTen + ' trả phép', x.HoTen + ' đã trả lại ' + soViet_(so) + ' ngày phép của đơn dưới đây.\nLý do trả: ' + lyDo, x); return { xong: true }; }
  thuHR_('Xin trả phép: ' + x.HoTen, x.HoTen + ' xin trả lại ' + soViet_(so) + ' ngày phép của đơn dưới đây.\nLý do trả: ' + lyDo, x);
  return {};
}

function npXuLyTra_(d, toi) {
  const ok = d.dongY === true, gc = vanBan_(d.ghiChu, 'Lý do từ chối', !ok);
  let t;
  const x = suaDon_(d.id, toi, function (x) {
    canHRXuLy_(x, toi);
    if (!traDangCho_(x)) throw new LoiApp('Yêu cầu trả phép đã được xử lý. Vui lòng tải lại trang.', 'DA_DOI');
    t = JSON.parse(x.TraPhep);
    t.tt = ok ? 'DONG_Y' : 'TU_CHOI'; t.ghiChu = gc;
    const cot = { TraPhep: JSON.stringify(t) };
    if (ok) { if (t.kieu === 'TOAN_BO') cot.TrangThai = NP.DA_TRA; else cot.SoNgay = x.SoNgay - t.soNgay; }
    return { buoc: ok ? 'DONG_Y_TRA' : 'TU_CHOI_TRA', ghiChu: (ok ? 'Đồng ý trả ' : 'Không đồng ý trả ') + soViet_(t.soNgay) + ' ngày' + (gc ? ': ' + gc : ''), cot: cot };
  });
  nhatKyGhi_(toi, ok ? 'Đồng ý trả phép' : 'Từ chối trả phép', x.HoTen + ', ' + soViet_(t.soNgay) + ' ngày');
  thu_([x.MaNV], ok ? 'Đã hoàn lại phép' : 'Yêu cầu trả phép không được duyệt', (ok ? 'HR đã hoàn lại ' : 'HR không đồng ý trả ') + soViet_(t.soNgay) + ' ngày phép.' + (gc ? '\nGhi chú: ' + gc : ''), x, 'cua_toi');
  return {};
}

function npHR_(d, toi) {
  const nam = canNamHoc_(d.nam);
  return { nam: nam, namNay: namHoc_(homNay_()), toi: toi.MaNV, chinhThuc: npChinhThuc_(), donVi: toi.laTong ? '' : toi.dvHR.join(', '),
    don: bang_('DonNghi').filter(function (x) { return namHoc_(x.TuNgay) === nam && trongQuyen_(toi, donViCua_(x)); }).sort(moiTao_).map(donGon_),
    quy: nhanSu_().filter(function (n) { return n.TrangThai !== DA_KHOA && trongQuyen_(toi, n.DonViCongTac); }).map(function (n) {
      const q = quyPhep_(n, nam); q.ma = n.MaNV; q.hoTen = n.HoTen; q.donVi = n.DonViCongTac; q.vao = n.NgayVaoLam; return q;
    }) };
}

function ngayNghiGon_(x) { return { dong: x._dong, nam: Number(x.NamHoc), loai: x.Loai, tu: x.TuNgay, den: x.DenNgay, ghiChu: x.GhiChu }; }
function dsNgayNghi_(d, toi) {
  const nam = canNamHoc_(d.nam);
  return { nam: nam, namNay: namHoc_(homNay_()), suaDuoc: toi.laTong, ds: bang_('NgayNghi').filter(function (x) { return Number(x.NamHoc) === nam; }).map(ngayNghiGon_).sort(function (a, b) { return a.tu < b.tu ? -1 : 1; }) };
}
function dongNgayNghi_(d) {
  const x = bang_('NgayNghi').find(function (y) { return y._dong === Number(d.dong) && y.TuNgay === d.tuCu && y.DenNgay === d.denCu; });
  if (!x) throw new LoiApp('Danh sách vừa thay đổi. Vui lòng tải lại trang.', 'DA_DOI');
  return x;
}
function luuNgayNghi_(d, toi) {
  const tu = canNgay_(d.tu), den = canNgay_(d.den), gc = ngan_(d.ghiChu, 'Tên kỳ nghỉ', 200, true);
  if (['LE', 'HE'].indexOf(d.loai) < 0) throw new LoiApp('Loại không hợp lệ', 'SAI');
  if (tu > den || namHoc_(tu) !== namHoc_(den)) throw new LoiApp('Khoảng ngày không hợp lệ hoặc vắt qua hai năm học', 'SAI');
  khoa_(function () {
    const dong = [String(namHoc_(tu)), d.loai, tu, den, antoan_(gc)];
    if (d.dong) ghiDong_('NgayNghi', dongNgayNghi_(d)._dong, dong); else ghiThem_('NgayNghi', [dong]);
  });
  nhatKyGhi_(toi, d.dong ? 'Sửa ngày nghỉ' : 'Thêm ngày nghỉ', gc + ': ' + ngayViet_(tu) + ' đến ' + ngayViet_(den));
  return {};
}
function xoaNgayNghi_(d, toi) {
  const x = khoa_(function () { const y = dongNgayNghi_(d); xoaDong_('NgayNghi', [y._dong]); return y; });
  nhatKyGhi_(toi, 'Xóa ngày nghỉ', x.GhiChu + ': ' + ngayViet_(x.TuNgay));
  return {};
}

// ---------- Email nghỉ phép: ai có email trong NhanSu thì nhận ----------
const CHU_KY = 'Phòng Tổ chức - Nhân sự, Đại học Y Dược Thành phố Hồ Chí Minh';
/** Địa chỉ trang web, lấy từ Script Property DIA_CHI_APP; chưa đặt thì email không có link */
function diaChi_() {
  const u = chu_(PropertiesService.getScriptProperties().getProperty('DIA_CHI_APP'));
  return /^https:\/\/[^\s"'<>]+$/.test(u) ? u.replace(/\/*$/, '/') : '';
}
const MO_TRANG = { duyet: ['#/nghiphep/duyet', 'Mở trang duyệt đơn'], hr: ['#/hr/nghiphep', 'Mở trang xử lý đơn'], cua_toi: ['#/nghiphep', 'Xem đơn của tôi'] };
function html_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/** Gửi mail kèm bảng thông tin đơn. trang: khóa trong MO_TRANG, bỏ trống = không có nút */
function thu_(ma, tieuDe, noiDung, don, trang) {
  const dong = [['Mã đơn', don.ID], ['Người nghỉ', don.HoTen], ['Đơn vị', don.DonVi],
    ['Thời gian', (don.TuNgay === don.DenNgay ? ngayViet_(don.TuNgay) : ngayViet_(don.TuNgay) + ' đến ' + ngayViet_(don.DenNgay)) + (don.Buoi ? ' (' + TEN_BUOI[don.Buoi] + ')' : '')],
    ['Số ngày', soViet_(don.SoNgay) + ' ngày'], ['Loại', don.Loai === 'BU_HE' ? 'Nghỉ bù hè' : 'Phép năm'], ['Lý do', don.LyDo]]
    .map(function (r) { return [r[0], String(r[1]).replace(/^'(?=[=+\-@])/, '')]; });
  const goc = diaChi_(), nut = goc ? MO_TRANG[trang] : null, link = nut ? goc + nut[0] : '', ky = CHU_KY;
  duyNhat_(ma).forEach(function (m) {
    const n = nhanSu_().find(function (x) { return x.MaNV === m; });
    if (!n || !n.Email || n.TrangThai === DA_KHOA) return;
    const chu = 'Chào ' + n.HoTen + ',\n\n' + noiDung + '\n\n' + dong.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n') + (nut ? '\n\n' + nut[1] + ': ' + link : '') + (goc ? '\n\nĐăng nhập hệ thống: ' + goc : '') + '\n\n' + ky;
    const html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#17332c;max-width:560px">' +
      '<p>Chào ' + html_(n.HoTen) + ',</p><p>' + html_(noiDung).replace(/\n/g, '<br>') + '</p>' +
      '<table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:16px 0">' +
      dong.map(function (r) { return '<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid #dce7df;color:#52695b;width:32%;vertical-align:top">' + r[0] + '</td><td style="padding:9px 0;border-bottom:1px solid #dce7df;font-weight:bold">' + html_(r[1]) + '</td></tr>'; }).join('') + '</table>' +
      (nut ? '<p style="margin:22px 0"><a href="' + link + '" style="display:inline-block;background:#087451;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">' + nut[1] + '</a></p>' : '') +
      (goc ? '<p>Đăng nhập hệ thống: <a href="' + html_(goc) + '" style="color:#087451;font-weight:bold">' + html_(goc) + '</a></p>' : '') +
      '<p style="color:#52695b">' + ky + '</p></div>';
    try { MailApp.sendEmail({ to: n.Email, subject: '[Nghỉ phép] ' + tieuDe, body: chu, htmlBody: html, name: 'Phòng TC-NS - Nghỉ phép' }); }
    catch (e) { console.error('Không gửi được email: ' + e); }
  });
}
function thuHR_(tieuDe, noiDung, don) {
  thu_(hrPhuTrach_(don.MaNV, donViCua_(don)), tieuDe, noiDung, don, 'hr');
}
/** Báo cho trưởng các đơn vị kiêm nhiệm biết, không cần duyệt */
function thuKiemNhiem_(n, don) {
  const dv = viTri_().filter(function (v) { return v.MaNV === n.MaNV && v.DonVi !== n.DonViCongTac && v.DonVi !== CAP_CAO; }).map(function (v) { return v.DonVi; });
  const t = viTri_().filter(function (v) { return v.VaiTro === VAI_TRO.TDV && dv.indexOf(v.DonVi) >= 0 && v.MaNV !== n.MaNV; }).map(function (v) { return v.MaNV; });
  if (t.length) thu_(t, 'Để biết: ' + n.HoTen + ' nghỉ phép', n.HoTen + ' kiêm nhiệm tại đơn vị của bạn và sẽ nghỉ ' + moTaDon_(don) + '. Email này chỉ để biết, không cần duyệt.', don);
}

// ---------- Chép từ Sheet nghỉ phép đang chạy (chỉ đọc bên đó) ----------

/**
 * Chạy tay. Chép ngày lễ, toàn bộ đơn nghỉ, bổ sung email và ngày vào làm.
 * Chạy lại được nhiều lần: mỗi lần THAY TOÀN BỘ tab DonNghi và NgayNghi bằng dữ liệu mới nhất của Sheet cũ.
 * Có gì không khớp thì dừng và không ghi gì cả.
 * Ghép người theo họ tên và đơn vị. Số CCCD chỉ dùng để tra trong lúc chạy, không chép sang và không ghi ra nhật ký.
 */
function chepNghiPhep() {
  if (npChinhThuc_()) throw new Error('Nghỉ phép đã dùng chính thức ở app này, không chép đè nữa.');
  const id = chu_(PropertiesService.getScriptProperties().getProperty('SHEET_CU'));
  if (!id) throw new Error('Chưa có Script Property SHEET_CU (ID của Sheet nghỉ phép đang chạy).');
  const cu = SpreadsheetApp.openById(id);
  const doc = function (ten) {
    const v = cu.getSheetByName(ten).getDataRange().getValues(), h = v[0].map(chu_);
    // Sheet đang chạy để trống tiêu đề của ba cột cuối
    if (ten === 'LEAVE_REQUESTS') ['half_day', 'return_info', 'leave_type'].forEach(function (c, i) { if (h.indexOf(c) < 0 && !h[17 + i]) h[17 + i] = c; });
    return v.slice(1).filter(function (r) { return chu_(r[0]); }).map(function (r) { const o = {}; h.forEach(function (c, i) { if (c) o[c] = r[i] === undefined ? '' : r[i]; }); return o; });
  };
  const loi = [], bao = [];
  const so0 = function (x) { return chu_(x).replace(/\D/g, '').replace(/^0+/, ''); };
  const hong = function (x) { return /^#[A-Z\/0!?]+/.test(chu_(x)); };          // ô bị lỗi công thức như #REF!
  const ngay = function (x, o) {
    if (x instanceof Date) return Utilities.formatDate(x, cu.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
    const m = /^(\d\d?)\/(\d\d?)\/(\d{4})$/.exec(chu_(x));
    if (!m) { loi.push('Ngày không đọc được: ' + o + ' "' + chu_(x) + '"'); return ''; }
    return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  };
  const luc = function (x) { const d = x instanceof Date ? x : new Date(chu_(x)); return isNaN(d) ? '' : Utilities.formatDate(d, MUI_GIO, 'yyyy-MM-dd HH:mm:ss'); };
  const so = function (x) { return typeof x === 'number' ? x : Number(chu_(x).replace(',', '.')); };

  khoa_(function () {
    xoaCache_();
    const ns = nhanSu_(), noi = {}, sua = [], tenCu = {};
    doc('EMPLOYEES').forEach(function (e) {
      const ten = ngan_(e.name, 'Họ tên', 100, true), dv = chu_(e.department), k = so0(e.cccd);
      tenCu[k] = ten;
      const cungTen = ns.filter(function (n) { return n.HoTen === ten; });
      const n = cungTen.find(function (x) { return x.DonViCongTac === dv; }) || (cungTen.length === 1 ? cungTen[0] : null);
      if (!n) { bao.push('Không có trong NhanSu: ' + ten + ' (' + dv + ')'); return; }
      if (noi[k] && noi[k] !== n) loi.push('Trùng mã số: ' + ten + ' và ' + noi[k].HoTen);
      noi[k] = n;
      const o = {}, em = hong(e.email) ? '' : chu_(e.email), vao = !chu_(e.start_date) || hong(e.start_date) ? '' : ngay(e.start_date, ten);
      if (hong(e.email) || hong(e.start_date)) bao.push(ten + ': email hoặc ngày vào làm bị lỗi #REF! ở Sheet cũ, cần nhập tay');
      if (em && !n.Email) o.Email = antoan_(em);
      else if (em && em.toLowerCase() !== n.Email.toLowerCase()) bao.push(ten + ': email khác nhau, giữ ' + n.Email + ' (Sheet cũ: ' + em + ')');
      if (vao && !n.NgayVaoLam) o.NgayVaoLam = vao;
      else if (vao && n.NgayVaoLam !== vao) bao.push(ten + ': ngày vào làm khác nhau, giữ ' + ngayViet_(n.NgayVaoLam) + ' (Sheet cũ: ' + ngayViet_(vao) + ')');
      if (Object.keys(o).length) sua.push([n._dong, o]);
    });

    const TT_CU = { pending: NP.CHO, approved: NP.DUYET, rejected: NP.TU_CHOI, hr_confirmed: NP.XAC_NHAN, hr_returned: NP.TRA_LAI, returned: NP.DA_TRA };
    const BUOC_CU = { return_pending: 'XIN_TRA', return_confirmed: 'DONG_Y_TRA', return_rejected: 'TU_CHOI_TRA' };
    const TRA_CU = { return_pending: 'CHO', return_confirmed: 'DONG_Y', return_rejected: 'TU_CHOI' };
    const ma = function (u) { u = so0(u); return noi[u] ? noi[u].MaNV : tenCu[u] || ''; };
    const dvMoi = {}; viTri_().forEach(function (v) { dvMoi[v.DonVi] = true; });
    const goc = {};
    const don = doc('LEAVE_REQUESTS').map(function (r) {
      const id = chu_(r.id), n = noi[so0(r.employee_id)];
      if (!n) { loi.push('Đơn ' + id + ': không tìm thấy ' + chu_(r.employee_name)); return null; }
      const tt = TT_CU[chu_(r.status).replace(/(_partial_returned)+$/, '')], sn = so(r.days);
      if (!tt) loi.push('Đơn ' + id + ': trạng thái lạ ' + r.status);
      if (!(sn > 0)) loi.push('Đơn ' + id + ': số ngày lạ ' + r.days);
      let ls = [], tra = '';
      try {
        ls = JSON.parse(chu_(r.history) || '[]').map(function (x) { return { luc: luc(x.time), tt: TT_CU[x.status] || BUOC_CU[x.status] || chu_(x.status), ten: chu_(x.actor_name), gc: chu_(x.note) }; });
        const t = JSON.parse(chu_(r.return_info) || 'null');
        if (t) tra = JSON.stringify({ tt: TRA_CU[t.status], kieu: { full: 'TOAN_BO', partial: 'MOT_PHAN', half: 'NUA_NGAY' }[t.return_type], soNgay: so(t.return_days),
          buoi: { morning: 'SANG', afternoon: 'CHIEU' }[t.return_session] || '', lyDo: chu_(t.reason), luc: luc(t.created_at), ghiChu: chu_(t.hr_note) });
      } catch (e) { loi.push('Đơn ' + id + ': không đọc được lịch sử'); }
      const o = { ID: id, MaNV: n.MaNV, HoTen: n.HoTen, DonVi: dvMoi[chu_(r.department)] ? chu_(r.department) : n.DonViCongTac, TuNgay: ngay(r.from_date, id), DenNgay: ngay(r.to_date, id),
        SoNgay: sn, Buoi: { morning: 'SANG', afternoon: 'CHIEU' }[chu_(r.half_day)] || '', Loai: chu_(r.leave_type) === 'summer_comp' ? 'BU_HE' : 'PHEP', LyDo: chu_(r.reason), DinhKem: chu_(r.attachment),
        TrangThai: tt, NguoiDuyet: ma(r.approver_id), GhiChuDuyet: chu_(r.approver_note), NguoiXacNhan: ma(r.hr_confirm), GhiChuHR: chu_(r.hr_note), TaoLuc: luc(r.created_at), CapNhat: luc(r.updated_at), TraPhep: tra, LichSu: JSON.stringify(ls) };
      if (o.Loai === 'PHEP' && NP_BO.indexOf(tt) < 0) {
        const k = n.MaNV + '|' + namHoc_(o.TuNgay), g = goc[k] = goc[k] || { dung: 0, cho: 0 };
        if (NP_DA_DUNG.indexOf(tt) >= 0) g.dung += sn; else g.cho += sn;
      }
      return COT.DonNghi.map(function (c) { return antoan_(o[c]); });
    });
    const nghi = doc('HOLIDAY_SETTINGS').map(function (h) {
      const tu = ngay(h.from_date, 'ngày lễ'), den = ngay(h.to_date, 'ngày lễ');
      return [String(namHoc_(tu)), chu_(h.type).indexOf('le_') === 0 ? 'LE' : 'HE', tu, den, antoan_(chu_(h.note) || chu_(h.type))];
    });
    if (loi.length) throw new Error('CHƯA CHÉP GÌ CẢ. Cần xử lý:\n- ' + loi.join('\n- '));

    if (sua.length) {      // ghi một lần cho nhanh, chỉ đổi đúng các ô cần bổ sung
      const sh = tab_('NhanSu'), h = tieuDe_('NhanSu'), r = sh.getRange(1, 1, sh.getLastRow(), h.length), v = r.getValues();
      sua.forEach(function (x) { h.forEach(function (c, i) { if (x[1][c] !== undefined) v[x[0] - 1][i] = x[1][c]; }); });
      r.setNumberFormat('@').setValues(v.map(function (d) { return d.map(function (x) { return x instanceof Date ? Utilities.formatDate(x, MUI_GIO, 'yyyy-MM-dd') : antoan_(x); }); }));
    }
    xoaCache_();
    [['DonNghi', don], ['NgayNghi', nghi]].forEach(function (x) {
      const sh = tab_(x[0], true), n = sh.getLastRow() - 1;
      if (n > 0) xoaDong_(x[0], Array.from({ length: n }, function (_x, i) { return i + 2; }));
      if (x[1].length) ghiThem_(x[0], x[1]);
    });

    // Đối chiếu: đọc lại từ tab mới, tính theo cách của app mới, so với tổng lấy từ Sheet cũ
    const lech = [];
    Object.keys(goc).forEach(function (k) {
      const p = k.split('|'), q = quyPhep_(nguoi_(p[0]), Number(p[1]));
      if (q.daDung !== goc[k].dung || q.dangCho !== goc[k].cho) lech.push(nguoi_(p[0]).HoTen + ' ' + p[1] + ': cũ ' + goc[k].dung + '/' + goc[k].cho + ', mới ' + q.daDung + '/' + q.dangCho);
    });
    Logger.log('Đã chép ' + bang_('DonNghi').length + '/' + don.length + ' đơn nghỉ, ' + nghi.length + ' kỳ nghỉ, cập nhật ' + sua.length + ' nhân sự.');
    Logger.log(lech.length ? 'LỆCH số phép:\n- ' + lech.join('\n- ') : 'Số phép đã dùng và đang chờ khớp với app cũ (' + Object.keys(goc).length + ' người có đơn).');
    if (bao.length) Logger.log('Cần biết:\n- ' + bao.join('\n- '));
  });
}

/** Chạy tay vào ngày chuyển hẳn: chép lần cuối, rồi bật gửi email và khóa việc chép đè. Khóa app cũ TRƯỚC khi chạy. */
function moNghiPhepChinhThuc() {
  chepNghiPhep();
  PropertiesService.getScriptProperties().setProperty('NGHI_PHEP_CHINH_THUC', 'x');
  Logger.log('Nghỉ phép đã chạy chính thức ở app này.');
}

// ======================= DỮ LIỆU =======================

function phieuGon_(p) {
  return { id: p.ID, thang: p.Thang, nopLuc: p.NopLuc, ma: p.MaNV, hoTen: p.HoTen, donVi: p.DonVi, chucDanh: p.ChucDanh, loaiPhieu: p.LoaiPhieu,
    khoa: khoaViTri_(p), thuong: p.Thuong, tong: p.TongDiem, loai: p.XepLoai, canCu: p.CanCu, trangThai: p.TrangThai,
    diemDuyet: p.DiemDuyet, loaiDuyet: p.LoaiDuyet, ghiChuDuyet: p.GhiChuDuyet };
}
function phieuDu_(p) {
  const o = phieuGon_(p);
  o.diem = {};
  MUC.forEach(function (m) { o.diem[m] = p[m]; });
  o.kpi = p.TongKPI; o.moTaThuong = p.MoTaThuong; o.thuongDuyet = p.ThuongDuyet;
  return o;
}

const COT_SO = MUC.concat(['TongKPI', 'Thuong', 'TongDiem', 'ThuongDuyet', 'DiemDuyet', 'PhienBan', 'SoNgay']);

function docBang_(sh, ten) {
  const v = sh.getDataRange().getValues();
  const tieuDe = (v[0] || []).map(chu_);
  const vt = COT[ten].map(function (c) { return tieuDe.indexOf(c); });
  const thieu = COT[ten].filter(function (c, i) { return vt[i] < 0; });
  if (thieu.length) throw new LoiApp('Tab ' + ten + ' thiếu cột: ' + thieu.join(', '), 'THIEU_COT');
  const kq = [];
  for (let i = 1; i < v.length; i++) {
    const o = { _dong: i + 1 };
    let co = false;
    COT[ten].forEach(function (c, j) {
      let x = vt[j] < 0 ? '' : v[i][vt[j]];
      if (x instanceof Date) x = Utilities.formatDate(x, MUI_GIO, c === 'Thang' ? 'yyyy-MM' : 'yyyy-MM-dd');
      if (x !== '') co = true;
      if (COT_SO.indexOf(c) >= 0) x = x === '' ? '' : Number(x);
      else x = chu_(x);
      o[c] = x;
    });
    if (co) kq.push(o);
  }
  return kq;
}

// Đọc mỗi tab một lần trong một yêu cầu; ghi xong thì đọc lại
let NHO = {};
function bang_(ten) { return NHO[ten] = NHO[ten] || docBang_(tab_(ten), ten); }
function phieu_() { return bang_('Phieu'); }

// NhanSu, ViTri ít thay đổi nên giữ thêm trong cache 60 giây (sửa tay trên Sheet sẽ có hiệu lực sau tối đa 60 giây)
function bangCache_(ten) {
  if (NHO[ten]) return NHO[ten];
  const c = CacheService.getScriptCache(), s = c.get('b:' + ten);
  if (s) return NHO[ten] = JSON.parse(s);
  const v = docBang_(tab_(ten), ten);
  try { c.put('b:' + ten, JSON.stringify(v), 60); } catch (e) { /* quá lớn thì thôi */ }
  return NHO[ten] = v;
}
function nhanSu_() { return bangCache_('NhanSu'); }
function viTri_() { return bangCache_('ViTri'); }
function xoaCache_() {
  CacheService.getScriptCache().removeAll(['b:NhanSu', 'b:ViTri']);
  delete NHO.NhanSu; delete NHO.ViTri;
}

function tab_(ten, taoMoi) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(ten);
  if (!sh) {
    if (!taoMoi) throw new LoiApp('Hệ thống chưa cài đặt xong (thiếu tab ' + ten + ')', 'CHUA_CAI');
    sh = ss.insertSheet(ten);
    damBao_(sh, 2, COT[ten].length);
    sh.getRange(1, 1, 1, COT[ten].length).setNumberFormat('@').setValues([COT[ten]])
      .setBackground('#0e5e52').setFontColor('#ffffff').setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function damBao_(sh, dong, cot) {
  if (sh.getMaxRows() < dong) sh.insertRowsAfter(sh.getMaxRows(), dong - sh.getMaxRows() + 200);
  if (sh.getMaxColumns() < cot) sh.insertColumnsAfter(sh.getMaxColumns(), cot - sh.getMaxColumns());
}
function dinhDang_(ten) { return COT[ten].map(function (c) { return COT_SO.indexOf(c) >= 0 ? 'General' : '@'; }); }

/** Ghi thêm dòng. `ds` theo thứ tự COT, riêng NhanSu/ViTri phải qua dongTheoTieuDe_ */
function ghiThem_(ten, ds) {
  const sh = tab_(ten), dau = sh.getLastRow() + 1, rong = ds[0].length;
  damBao_(sh, dau + ds.length - 1, rong);
  const r = sh.getRange(dau, 1, ds.length, rong);
  if (ten === 'NhanSu' || ten === 'ViTri') r.setNumberFormat('@');
  else { const f = dinhDang_(ten); r.setNumberFormats(ds.map(function () { return f; })); }
  r.setValues(ds);
  SpreadsheetApp.flush();
  delete NHO[ten];
}
function ghiDong_(ten, dong, v) {
  tab_(ten).getRange(dong, 1, 1, v.length).setNumberFormats([dinhDang_(ten)]).setValues([v]);
  SpreadsheetApp.flush();
  delete NHO[ten];
}
function tieuDe_(ten) { const sh = tab_(ten); return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(chu_); }
function dongTheoTieuDe_(ten, o) { return tieuDe_(ten).map(function (c) { return o[c] === undefined ? '' : o[c]; }); }
/** Ghi một số cột của một dòng, không đụng các cột khác */
function capNhat_(ten, dong, o) {
  const sh = tab_(ten), h = tieuDe_(ten), r = sh.getRange(dong, 1, 1, h.length), v = r.getValues()[0];
  h.forEach(function (c, i) { if (o[c] !== undefined) v[i] = o[c]; else if (typeof v[i] === 'string') v[i] = antoan_(v[i]); });
  r.setValues([v]);
  SpreadsheetApp.flush();
  if (ten !== 'Phieu') { delete NHO[ten]; return; }
  // Phiếu: sửa luôn bản đang giữ để "Duyệt tất cả" không phải đọc lại sau mỗi dòng
  const p = NHO.Phieu && NHO.Phieu.find(function (x) { return x._dong === dong; });
  if (p) Object.keys(o).forEach(function (c) { p[c] = typeof o[c] === 'string' ? o[c].replace(/^'/, '') : o[c]; });
}

function nhatKyGhi_(toi, viec, chiTiet) {
  try { khoa_(function () { ghiThem_('NhatKy', [[bayGio_(), toi.MaNV, antoan_(toi.HoTen), viec, antoan_(String(chiTiet).slice(0, 500))]]); }); }
  catch (e) { console.error('Không ghi được nhật ký: ' + e); }
}

// ======================= TIỆN ÍCH =======================

function chu_(x) { return x === null || x === undefined ? '' : String(x).trim(); }
function ngan_(x, ten, max, batBuoc) {
  const s = chu_(x).replace(/[\u0000-\u001f|]/g, ' ').replace(/\s+/g, ' ').trim();
  if (batBuoc && !s) throw new LoiApp('Vui lòng nhập: ' + ten, 'SAI');
  if (s.length > max) throw new LoiApp(ten + ' quá dài', 'SAI');
  return s;
}
/** Chặn nội dung bị Google Sheet hiểu thành công thức */
function antoan_(x) { return typeof x === 'string' && /^[=+\-@']/.test(x) ? "'" + x : x; }
function duyNhat_(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
function soSanh_(a, b) { return a.localeCompare(b, 'vi'); }
function bayGio_() { return Utilities.formatDate(new Date(), MUI_GIO, 'yyyy-MM-dd HH:mm:ss'); }
function ngayViet_(s) { return s.split('-').reverse().join('/'); }
function ngauNhien_() { return Utilities.getUuid().replace(/-/g, ''); }

let DO_KHOA = 0;
function khoa_(f) {
  if (DO_KHOA) return f();
  const l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw new LoiApp('Hệ thống đang bận. Vui lòng thử lại sau ít giây.', 'BAN');
  DO_KHOA++;
  ['Phieu', 'KyDanhGia', 'TaiKhoan', 'DonNghi', 'NgayNghi'].forEach(function (t) { delete NHO[t]; });
  try { return f(); } finally { DO_KHOA--; SpreadsheetApp.flush(); l.releaseLock(); }
}

let BI_MAT_NHO = null;
function biMat_() {
  BI_MAT_NHO = BI_MAT_NHO || PropertiesService.getScriptProperties().getProperty('BI_MAT');
  if (!BI_MAT_NHO) throw new LoiApp('Chưa cài đặt xong: cần chạy hàm caiDat trong Apps Script', 'CHUA_CAI');
  return BI_MAT_NHO;
}
function b64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function hmac_(s) { return b64_(Utilities.computeHmacSha256Signature(s, biMat_(), Utilities.Charset.UTF_8)); }
function bamNgan_(s) { return b64_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
/** Băm mật khẩu: có muối riêng từng người và khóa bí mật nằm ngoài Sheet */
function bam_(mk, muoi) {
  let h = hmac_(muoi + '\n' + mk);
  for (let i = 0; i < BAM_LAP; i++) h = hmac_(h + muoi);
  return h;
}
function bangNhau_(a, b) {
  a = String(a); b = String(b);
  let k = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) k |= a.charCodeAt(i) ^ (b.charCodeAt(i % (b.length || 1)) || 0);
  return k === 0;
}
function kyVe_(o, giay) {
  o.h = Math.floor(Date.now() / 1000) + giay;
  const s = b64_(Utilities.newBlob(JSON.stringify(o)).getBytes());
  return s + '.' + hmac_('ve.' + s);
}
function moVe_(ve, buoc) {
  const p = String(ve || '').split('.');
  const het = new LoiApp('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'HET_PHIEN');
  if (p.length !== 2 || !bangNhau_(hmac_('ve.' + p[0]), p[1])) throw het;
  const o = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p[0])).getDataAsString());
  if (o.b !== buoc || o.h < Date.now() / 1000) throw het;
  return o;
}
