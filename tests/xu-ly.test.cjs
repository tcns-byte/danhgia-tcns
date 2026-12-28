// Chạy: npm test
const test = require('node:test'), as = require('node:assert/strict');
const { taoMoiTruong, duLieuThu, duLieuDonVi } = require('./gia-lap.cjs');

const DIEM = { i11: 2, i12: 2, i13: 2, i14: 2, i15: 2, i211: 1, i212: 1, i213: 1, i221: 2, i222: 1, i231: 1, i232: 1, i241: 1, i242: 1, i31: 2, i32: 2, i33: 2, ii1: 18, ii2: 16, ii3: 26 }; // 86
const PQ = 'Phòng D', BC = 'Bộ môn A', BGH = 'Ban Giám hiệu';

function dung(gio = '2027-01-26T10:00:00+07:00', dl = duLieuThu) {
  const m = taoMoiTruong(dl(), { gio });
  m.props.DIA_CHI_APP = 'https://thu.example.com';
  m.chay('caiDat()');
  const mk = Object.fromEntries(dl().NhanSu.slice(1).map(r => [r[2], r[2]]));
  m.mkTam = mk; m.tk = {};
  m.duoc = (h, d, t) => { const r = m.goi(h, d, t); as.ok(r.ok, h + ': ' + r.loi + ' ' + m.log.slice(-1)); return r.duLieu; };
  m.hong = (h, d, t, ma) => { const r = m.goi(h, d, t); as.equal(r.ok, false, h + ' đáng lẽ phải bị chặn'); if (ma) as.equal(r.ma, ma, r.loi); return r; };
  m.vao = ten => {
    if (m.tk[ten]) return m.tk[ten];
    let r = m.duoc('dangNhap', { tenDangNhap: ten, matKhau: mk[ten] });
    if (r.buoc === 'doiMatKhau') r = m.duoc('doiMatKhau', { ve: r.ve, moi: 'mat-khau-moi-1' });
    return m.tk[ten] = r.token;
  };
  m.nop = (ten, ma, dv, loai, them = {}, thang = '2027-01') => m.duoc('nopPhieu', { thang, viTri: [ma, dv, loai].join('|'), diem: { ...DIEM, ...them.diem }, thuong: them.thuong || 0, moTaThuong: them.moTa || '', canCu: them.canCu || '' }, m.vao(ten));
  return m;
}

test('đăng nhập: mật khẩu tạm, đổi mật khẩu, khóa tạm', () => {
  const m = dung();
  as.equal(m.duoc('dangNhap', { tenDangNhap: 'THU', matKhau: m.mkTam.thu }).buoc, 'doiMatKhau');
  const r = m.duoc('dangNhap', { tenDangNhap: 'hr', matKhau: 'hr' });
  as.equal(r.buoc, 'doiMatKhau'); as.equal(m.mail.length, 0);
  m.hong('trangChu', {}, r.ve, 'HET_PHIEN');               // vé đổi mật khẩu không dùng làm phiên được
  const t = m.vao('thu');
  as.equal(m.duoc('trangChu', {}, t).nguoi.ma, 'TD006');
  m.hong('doiMatKhau', { cu: 'sai', moi: 'mat-khau-khac-2' }, t, 'SAI_MK');
  m.duoc('doiMatKhau', { cu: 'mat-khau-moi-1', moi: 'mat-khau-khac-2' }, t);
  m.hong('trangChu', {}, t, 'HET_PHIEN');                   // đổi mật khẩu thì phiên cũ hết hiệu lực
  for (let i = 0; i < 5; i++) m.hong('dangNhap', { tenDangNhap: 'vidu', matKhau: 'sai' }, null, 'SAI_MK');
  m.hong('dangNhap', { tenDangNhap: 'vidu', matKhau: m.mkTam.vidu }, null, 'TAM_KHOA');
  as.ok(!JSON.stringify(m.doc('TaiKhoan')).includes('mat-khau'));
  as.equal(m.post({ khoa: 'sai', hanhDong: 'trangChu' }).ma, 'CAM');
  as.equal(m.goi('constructor', {}).ma, 'SAI');
});

test('phiếu: kiểm điểm, A+ cần căn cứ, sửa trước khi duyệt, chống công thức', () => {
  const m = dung(), t = m.vao('thu'), viTri = 'TD006|' + PQ + '|HCHTPV';
  const goc = { thang: '2027-01', viTri, diem: DIEM, thuong: 0 };
  m.hong('nopPhieu', { ...goc, diem: { ...DIEM, ii1: 10 } }, t, 'SAI');
  m.hong('nopPhieu', { ...goc, diem: { ...DIEM, i11: '2' } }, t, 'SAI');
  m.hong('nopPhieu', { ...goc, thuong: 7.5 }, t, 'SAI');
  m.hong('nopPhieu', { ...goc, thuong: 1 }, t, 'SAI');
  m.hong('nopPhieu', { ...goc, thuong: 5, moTaThuong: 'Có' }, t, 'SAI');       // 91 điểm, thiếu căn cứ
  m.hong('nopPhieu', { ...goc, viTri: 'TD005|' + PQ + '|HCHTPV' }, t, 'KHONG_CO');
  m.hong('nopPhieu', { ...goc, thang: '2026-11' }, t, 'CHUA_MO');
  m.hong('nopPhieu', { ...goc, thang: '2027-02' }, t, 'CHUA_MO');
  as.deepEqual(m.duoc('nopPhieu', goc, t), { trangThai: 'CHO_DUYET', tong: 86, loai: 'A', suaLai: false });
  const r = m.duoc('nopPhieu', { ...goc, thuong: 5, moTaThuong: '=IMPORTRANGE("x")', canCu: '+căn cứ' }, t);
  as.deepEqual([r.tong, r.loai, r.suaLai], [91, 'A+', true]);
  as.equal(m.doc('Phieu').length, 1);
  as.equal(m.duoc('layPhieu', { thang: '2027-01', viTri }, t).phieu.moTaThuong, '=IMPORTRANGE("x")');
});

test('ai chấm phiếu nào', () => {
  const m = dung();
  as.equal(m.nop('phohieutruong', 'TD002', BC, 'GV').trangThai, 'TU_DUYET');
  as.equal(m.nop('hieutruong', 'TD001', 'Bộ môn B', 'GV').trangThai, 'TU_DUYET');
  as.equal(m.nop('hieutruong', 'TD001', BGH, 'HCHTPV').trangThai, 'CAP_TREN');
  m.nop('phohieutruong', 'TD002', BC, 'HCHTPV');
  m.nop('phohieutruong', 'TD002', BGH, 'HCHTPV');
  m.nop('minhhoa', 'TD007', BC, 'GV');
  m.nop('thu', 'TD006', PQ, 'HCHTPV');
  const ten = t => m.duoc('dsCham', { thang: '2027-01' }, m.vao(t)).phieu.map(p => p.khoa).sort();
  as.deepEqual(ten('hieutruong'), ['TD002|' + BC + '|HCHTPV', 'TD002|' + BGH + '|HCHTPV'].sort());
  as.deepEqual(ten('phohieutruong'), ['TD007|' + BC + '|GV']);
  as.deepEqual(ten('truongphong'), ['TD006|' + PQ + '|HCHTPV']);
  as.deepEqual(ten('hr'), []); as.deepEqual(ten('thu'), []);
  const kd = m.duoc('theoDoi', { thang: '2027-01' }, m.vao('hr')).donVi.find(d => d.donVi === BGH);
  as.deepEqual([kd.capTren, kd.choDuyet], [1, 1]);
  as.deepEqual(m.duoc('trangChu', {}, m.vao('phohieutruong')).thang[0].viTri.length, 3);
});

test('duyệt: đúng người, lý do khi sửa điểm, duyệt tất cả bỏ qua A+, hoàn tác', () => {
  const m = dung();
  m.nop('thu', 'TD006', PQ, 'HCHTPV'); m.nop('vidu', 'TD005', PQ, 'HCHTPV', { thuong: 5, moTa: 'x', canCu: 'y' });
  const tp = m.vao('truongphong'), ds = m.duoc('dsCham', {}, tp).phieu, thu = ds.find(p => p.ma === 'TD006');
  m.hong('chiTiet', { id: thu.id }, m.vao('phohieutruong'), 'CAM');
  m.hong('duyet', { id: thu.id, thuong: 0, diem: 86 }, m.vao('thu'), 'CAM');
  m.hong('duyet', { id: thu.id, thuong: 0, diem: 80 }, tp, 'SAI');
  as.deepEqual(m.duoc('duyetTatCa', { thang: '2027-01', ids: ds.map(p => p.id) }, tp), { daDuyet: 1, aCong: 1 });
  m.hong('nopPhieu', { thang: '2027-01', viTri: thu.khoa, diem: DIEM, thuong: 0 }, m.vao('thu'), 'DA_DUYET');
  m.duoc('boDuyet', { id: thu.id }, tp);
  m.hong('duyet', { id: thu.id, thuong: 0, diem: 86, nopLuc: '2020-01-01' }, tp, 'DA_DOI');
  as.equal(m.duoc('duyet', { id: thu.id, thuong: 0, diem: 69.5, ghiChu: 'Điều chỉnh' }, tp).loai, 'B');
  const p = m.duoc('lichSu', {}, m.vao('thu'))[0];
  as.deepEqual([p.trangThai, p.diemDuyet, p.loaiDuyet, p.ghiChuDuyet], ['DA_DUYET', 69.5, 'B', 'Điều chỉnh']);
});

test('HR: quyền, khóa sổ, nhắc, nhân sự', () => {
  const m = dung(), hr = m.vao('hr');
  ['theoDoi', 'dsNhanSu', 'datLaiMatKhau', 'namXem', 'baoCao', 'nhatKy'].forEach(h => m.hong(h, { thang: '2027-01', nam: 2026, ma: 'TD001' }, m.vao('truongphong'), 'CAM'));
  const truoc = m.mail.length, n = m.duoc('nhac', { thang: '2027-01' }, hr);
  as.deepEqual(n, { daGui: 5, khongEmail: 2 }); as.equal(m.mail.length, truoc + 5);
  m.hong('nhac', { thang: '2027-01' }, hr, 'SOM');
  m.duoc('luuKy', { thang: '2027-01', moTu: '2027-01-25', hanNop: '2027-02-08', hanDuyet: '2027-02-12' }, hr);
  m.hong('luuKy', { thang: '2027-01', moTu: '2027-01-25', hanNop: '2027-02-30', hanDuyet: '2027-03-01' }, hr, 'SAI');
  m.duoc('khoaKy', { thang: '2027-01' }, hr);
  m.hong('nopPhieu', { thang: '2027-01', viTri: 'TD006|' + PQ + '|HCHTPV', diem: DIEM, thuong: 0 }, m.vao('thu'), 'DA_KHOA');
  m.hong('moKy', { thang: '2027-01' }, hr, 'SAI'); m.duoc('moKy', { thang: '2027-01', lyDo: 'Bổ sung' }, hr);
  as.equal(m.duoc('theoDoi', { thang: '2027-01' }, hr).ky.hanNop, '2027-02-08');

  const moi = { hoTen: 'Người Mới', tenDangNhap: 'nguoimoi', email: '', donVi: PQ, ngayVaoLam: '2027-01-02' };
  m.hong('luuNguoi', { ...moi, tenDangNhap: 'thu' }, hr, 'TRUNG');
  as.equal(m.duoc('luuNguoi', moi, hr).ma, 'NV008');
  const vt = { ma: 'NV008', donVi: PQ, chucDanh: 'Chuyên viên', vaiTro: 'Nhân viên', loaiPhieu: 'HCHTPV', nguoiCham: '', donViCham: '' };
  m.duoc('luuViTri', vt, hr); m.hong('luuViTri', vt, hr, 'TRUNG');
  m.mkTam.nguoimoi = 'nguoimoi';
  m.nop('nguoimoi', 'NV008', PQ, 'HCHTPV');
  m.hong('xoaViTri', { khoa: 'NV008|' + PQ + '|HCHTPV' }, hr, 'CO_PHIEU');
  m.duoc('luuNguoi', { ...moi, ma: 'NV008', khoa: true }, hr);
  m.hong('trangChu', {}, m.tk.nguoimoi, 'HET_PHIEN');
  m.hong('luuNguoi', { ma: 'TD004', hoTen: 'Nhân Sự Mẫu', tenDangNhap: 'hr', donVi: PQ, khoa: true }, hr, 'SAI');
  m.hong('luuViTri', { ...vt, ma: 'TD004', vaiTro: 'Nhân viên', khoaCu: 'TD004|' + PQ + '|HCHTPV' }, hr, 'SAI');
});

test('kết thúc năm: chỉ dọn khi đã khóa và bản sao khớp', () => {
  const m = dung('2027-12-05T10:00:00+07:00');
  m.nop('vidu', 'TD005', PQ, 'HCHTPV', {}, '2027-11'); m.vao('thu'); m.gio = '2027-12-26T10:00:00+07:00'; m.tk = {}; m.mkTam.thu = 'mat-khau-moi-1';
  m.nop('thu', 'TD006', PQ, 'HCHTPV', { thuong: 1.5, moTa: '=1+1\ndòng hai' }, '2027-12');
  m.gio = '2028-01-26T10:00:00+07:00'; m.tk = {};
  m.mkTam = Object.assign(m.mkTam, { thu: 'mat-khau-moi-1', vidu: 'mat-khau-moi-1' });
  const hr = m.vao('hr');
  m.nop('thu', 'TD006', PQ, 'HCHTPV', {}, '2028-01');
  m.hong('namSaoLuu', { nam: 2027 }, hr, 'CHUA_KHOA');
  m.duoc('khoaKy', { thang: '2027-11' }, hr); m.duoc('khoaKy', { thang: '2027-12' }, hr);
  m.hong('namDon', { nam: 2027, xacNhan: 'DON 2027' }, hr, 'LECH');
  const s = m.duoc('namSaoLuu', { nam: 2027 }, hr);
  as.deepEqual([s.saoLuu.khop, s.saoLuu.soPhieu], [true, 2]);
  m.duoc('moKy', { thang: '2027-12', lyDo: 'sửa' }, hr);
  m.duoc('luuKy', { thang: '2027-12', moTu: '2027-12-25', hanNop: '2028-01-31', hanDuyet: '2028-01-31' }, hr);        // cho nộp trễ
  m.nop('thu', 'TD006', PQ, 'HCHTPV', {}, '2027-12');
  m.duoc('khoaKy', { thang: '2027-12' }, hr);
  m.hong('namDon', { nam: 2027, xacNhan: 'DON 2027' }, hr, 'LECH');            // dữ liệu đổi sau khi sao lưu
  m.duoc('namSaoLuu', { nam: 2027 }, hr);
  m.hong('namDon', { nam: 2027, xacNhan: 'x' }, hr, 'SAI');
  const ns = JSON.stringify([m.doc('NhanSu'), m.doc('ViTri'), m.doc('TaiKhoan')]);
  as.equal(m.duoc('namDon', { nam: 2027, xacNhan: 'don 2027' }, hr).soPhieu, 0);
  as.deepEqual(m.doc('Phieu').map(p => p.Thang), ['2028-01']);
  as.ok(m.doc('NhatKy').every(r => String(r.ThoiGian).startsWith('2028')));
  as.equal(JSON.stringify([m.doc('NhanSu'), m.doc('ViTri'), m.doc('TaiKhoan')]), ns);
  as.equal(m.file.at(-1).getSheetByName('Phieu').getLastRow(), 3);
});

test('không đòi phiếu của tháng trước khi bắt đầu dùng app', () => {
  const m = dung();
  as.deepEqual(m.duoc('trangChu', {}, m.vao('thu')).thang.map(t => t.ky.thang), ['2027-01']);
  m.hong('nopPhieu', { thang: '2026-12', viTri: 'TD006|' + PQ + '|HCHTPV', diem: DIEM, thuong: 0 }, m.vao('thu'), 'CHUA_MO');
});

test('đặt lại mật khẩu: về đúng tên đăng nhập, phiên cũ hết hiệu lực, phải đổi lại', () => {
  const m = dung(), t = m.vao('thu'), hr = m.vao('hr');
  m.hong('dangNhap', { tenDangNhap: 'thu', matKhau: 'thu' }, null, 'SAI_MK');     // đã đổi thì mật khẩu mặc định không dùng được nữa
  m.duoc('datLaiMatKhau', { ma: 'TD006' }, hr);
  m.hong('trangChu', {}, t, 'HET_PHIEN');
  m.hong('dangNhap', { tenDangNhap: 'thu', matKhau: 'mat-khau-moi-1' }, null, 'SAI_MK');
  const r = m.duoc('dangNhap', { tenDangNhap: 'thu', matKhau: 'thu' });
  as.equal(r.buoc, 'doiMatKhau');
  m.hong('trangChu', {}, r.ve, 'HET_PHIEN');
  m.hong('doiMatKhau', { cu: 'thu', moi: 'mat-khau-khac-2' }, r.ve, 'HET_PHIEN');
  m.duoc('doiMatKhau', { ve: r.ve, moi: 'mat-khau-khac-2' });
  m.hong('doiMatKhau', { ve: r.ve, moi: 'mat-khau-khac-3' }, null, 'HET_PHIEN');  // vé chỉ dùng được một lần
  as.equal(m.duoc('dangNhap', { tenDangNhap: 'truongphong', matKhau: 'truongphong' }).buoc, 'doiMatKhau');
});

// ---------- Nghỉ phép ----------
const CU = 'sheet-cu-gia';
function dungNP(gio = '2027-01-20T10:00:00+07:00') {
  const m = dung(gio), hr = m.vao('hr');
  m.duoc('luuNgayNghi', { loai: 'LE', tu: '2027-02-04', den: '2027-02-10', ghiChu: 'Tết' }, hr);
  m.duoc('luuNgayNghi', { loai: 'HE', tu: '2027-06-07', den: '2027-06-25', ghiChu: 'Nghỉ hè' }, hr);
  m.don = (ten, tu, den, them = {}) => m.duoc('npTao', { tuNgay: tu, denNgay: den || tu, lyDo: 'Việc nhà', ...them }, m.vao(ten));
  m.quy = ten => m.duoc('npTrang', { nam: 2026 }, m.vao(ten)).quy;
  m.donCua = ten => m.duoc('npTrang', { nam: 2026 }, m.vao(ten)).don;
  return m;
}

test('nghỉ phép: đếm ngày, giới hạn, trùng ngày, năm học', () => {
  const m = dungNP(), t = m.vao('thu'), don = (tuNgay, denNgay, them) => ({ tuNgay, denNgay, lyDo: 'x', ...them });
  as.equal(m.don('thu', '2027-02-03', '2027-02-15').soNgay, 4);                       // bỏ Tết, thứ bảy, chủ nhật
  as.deepEqual([m.quy('thu').dangCho, m.quy('thu').conLai], [4, 12]);
  m.hong('npTao', don('2027-02-15', '2027-02-16'), t, 'TRUNG');
  m.hong('npTao', don('2027-02-06', '2027-02-07'), t, 'SAI');
  m.hong('npTao', don('2027-06-30', '2027-07-01'), t, 'SAI');
  m.hong('npTao', don('2027-03-01', '2027-03-11'), t, 'SAI');                         // 9 ngày > 8 còn lại
  m.hong('npTao', don('2027-03-01', '2027-03-02', { buoi: 'SANG' }), t, 'SAI');
  m.hong('npTao', don('2027-03-01', '2027-03-01', { dinhKem: 'javascript:alert(1)' }), t, 'SAI');
  as.equal(m.don('thu', '2027-03-01', null, { buoi: 'SANG' }).soNgay, 0.5);
  as.equal(m.don('thu', '2027-03-01', null, { buoi: 'CHIEU' }).soNgay, 0.5);          // cùng ngày khác buổi thì được
  m.hong('npTao', don('2027-03-01', '2027-03-01'), t, 'TRUNG');
  m.duoc('npHuy', { id: m.donCua('thu').find(x => x.soNgay === 4).id }, t);
  as.equal(m.quy('thu').dangCho, 1);
});

test('nghỉ phép: duyệt, HR xác nhận, trả phép', () => {
  const m = dungNP(), tp = m.vao('truongphong'), hr = m.vao('hr');
  m.don('thu', '2027-03-01', '2027-03-05'); const id = m.donCua('thu')[0].id;
  m.hong('npDuyet', { id, dongY: true }, m.vao('phohieutruong'), 'CAM');
  m.hong('npDuyet', { id, dongY: true }, m.vao('thu'), 'CAM');
  m.hong('npXacNhan', { id, dongY: true }, hr, 'DA_DOI');
  as.equal(m.duoc('npDsDuyet', {}, tp).cho.length, 1); as.equal(m.duoc('trangChu', {}, tp).nghiPhep.choDuyet, 1);
  m.hong('npDuyet', { id, dongY: false }, tp, 'SAI');
  m.duoc('npDuyet', { id, dongY: true }, tp); m.hong('npDuyet', { id, dongY: true }, tp, 'DA_DOI');
  as.equal(m.quy('thu').daDung, 5);
  m.hong('npXacNhan', { id, dongY: true }, tp, 'CAM');
  m.duoc('npXacNhan', { id, dongY: false, ghiChu: 'Thiếu' }, hr); as.deepEqual([m.quy('thu').daDung, m.quy('thu').dangCho], [0, 5]);
  m.duoc('npXacNhan', { id, dongY: true }, hr);
  m.hong('npTra', { id, kieu: 'MOT_PHAN', soNgay: 5, lyDo: 'x' }, m.vao('thu'), 'SAI');
  m.duoc('npTra', { id, kieu: 'MOT_PHAN', soNgay: '1.5', lyDo: 'Bận' }, m.vao('thu')); as.equal(m.quy('thu').daDung, 5);
  m.hong('npTra', { id, kieu: 'TOAN_BO', lyDo: 'x' }, m.vao('thu'), 'SAI');
  m.duoc('npXuLyTra', { id, dongY: true }, hr); as.equal(m.quy('thu').daDung, 3.5);
  m.duoc('npTra', { id, kieu: 'TOAN_BO', lyDo: 'x' }, m.vao('thu')); m.duoc('npXuLyTra', { id, dongY: true }, hr);
  as.equal(m.quy('thu').daDung, 0); as.equal(m.donCua('thu')[0].trangThai, 'DA_TRA_PHEP'); as.equal(m.donCua('thu')[0].lichSu.length, 8);
  m.don('thu', '2027-01-20'); const id2 = m.donCua('thu').find(x => x.tu === '2027-01-20').id; m.duoc('npDuyet', { id: id2, dongY: true }, hr);   // HR duyệt thay
  m.hong('npTra', { id: id2, kieu: 'TOAN_BO', lyDo: 'x' }, m.vao('thu'), 'SAI');                                    // đã tới ngày nghỉ
  // mail: tạo đơn báo người duyệt; duyệt và xác nhận đều báo người tạo đơn
  const nsThu = m.chinh.getSheetByName('NhanSu').o.find(r => r[0] === 'TD006'); nsThu[3] = 'thu@example.com'; m.cache = {};
  m.mail.length = 0; m.don('thu', '2027-03-10'); as.deepEqual(m.mail.map(x => x.to), ['tp@example.com']);
  const id3 = m.donCua('thu').find(x => x.tu === '2027-03-10').id, co = t => m.mail.some(x => x.to === 'thu@example.com' && x.subject.includes(t));
  m.duoc('npDuyet', { id: id3, dongY: true }, m.vao('truongphong')); as.ok(co('đã được duyệt'));
  m.duoc('npXacNhan', { id: id3, dongY: true }, hr); as.ok(co('đã được xác nhận'));
  m.mail.length = 0; m.don('thu', '2027-03-11', '2027-03-11', { lyDo: '<b>quê</b>' }); const th = m.mail[0];
  as.ok(th.subject.includes('Lê Văn Thử') && th.htmlBody.includes('&lt;b&gt;quê') && !th.htmlBody.includes('<b>quê') && th.htmlBody.includes('/#/nghiphep/duyet') && th.htmlBody.includes('href="https://thu.example.com/"') && th.body.includes('Mã đơn: NP'));
});

test('nghỉ phép: ai duyệt cho trưởng đơn vị, HR không tự xử lý, giảng viên nghỉ hè', () => {
  const m = dungNP(), hr = m.vao('hr');
  as.equal(m.don('truongphong', '2027-03-01').tuDuyet, false);
  as.deepEqual(m.duoc('npDsDuyet', {}, m.vao('hieutruong')).cho.map(x => x.ma), ['TD003']);
  as.equal(m.don('hieutruong', '2027-03-01').tuDuyet, true);
  m.don('hr', '2027-03-01'); const id = m.donCua('hr')[0].id;
  m.hong('npDuyet', { id, dongY: true }, hr, 'CAM'); m.duoc('npDuyet', { id, dongY: true }, m.vao('truongphong')); m.hong('npXacNhan', { id, dongY: true }, hr, 'CAM');
  const pht = m.vao('phohieutruong'), he = { tuNgay: '2027-06-10', denNgay: '2027-06-10', lyDo: 'x' };
  m.hong('npTao', he, pht, 'SAI');                                                     // giảng viên trong kỳ hè
  as.equal(m.don('minhhoa', '2027-06-10').soNgay, 1);                                  // trợ giảng thì được
  as.equal(m.don('thu', '2027-06-10').soNgay, 1);
  m.hong('npTao', { ...he, loai: 'BU_HE' }, pht, 'SAI'); m.hong('npTao', { ...he, tuNgay: '2027-06-01', denNgay: '2027-06-01', loai: 'BU_HE' }, m.vao('thu'), 'SAI');
  as.equal(m.don('phohieutruong', '2027-06-01', '2027-06-04', { loai: 'BU_HE' }).soNgay, 4);
  as.deepEqual([m.quy('phohieutruong').buHe, m.quy('phohieutruong').dangCho], [4, 0]);
  ['npHR', 'npXacNhan', 'npXuLyTra', 'luuNgayNghi', 'xoaNgayNghi'].forEach(h => m.hong(h, {}, m.vao('truongphong'), 'CAM'));
});

test('chép từ Sheet cũ: không mang CCCD, khớp số phép, không khớp thì không ghi gì, chính thức rồi thì không chép đè', () => {
  const m = dung(), H = ['id', 'employee_id', 'employee_name', 'department', 'from_date', 'to_date', 'days', 'reason', 'status', 'approver_id', 'approver_note', 'hr_confirm', 'hr_note', 'created_at', 'updated_at', 'attachment', 'history'];
  const A = '000000000011', B = '000000000022', T = '000000000033';
  const d = (id, u, ten, tu, den, n, tt, duoi = ['none', '', ''], them = {}) => [...H.map(h => ({ id, employee_id: u, employee_name: ten, department: 'Tên đơn vị cũ', from_date: tu, to_date: den, days: n, status: tt, reason: '=1+1', created_at: '2026-12-25T03:56:00.460Z', history: '[]', ...them })[h] ?? ''), ...duoi];
  // Google Sheet có thể tự bỏ số 0 ở đầu nên thử cả dạng số
  const nguoi = [['cccd', 'name', 'department', 'role', 'email', 'start_date'], [A, 'Lê Văn Thử', PQ, 'employee', 'thu@example.com', '15/01/2017'], [22, 'Phạm Thị Minh Họa', BC, 'employee', '#REF!', '#REF!'], [T, 'Trưởng Phòng Mẫu', PQ, 'employee', '', '']];
  const le = [['year', 'type', 'from_date', 'to_date', 'note'], ['2026', 'le_tet_duong_lich', '01/01/2027', '01/01/2027', 'Tết'], ['2026', 'summer', '07/06/2027', '25/06/2027', 'Hè']];
  const don = [H, d('LR1', A, 'Lê Văn Thử', '01/03/2027', '02/03/2027', '1,5', 'approved_partial_returned', ['none', '{"return_type":"half","return_days":0.5,"status":"return_confirmed","reason":"x","return_session":"morning","created_by":"' + A + '"}', 'annual'],
    { approver_id: T, hr_confirm: '000000000099', history: JSON.stringify([{ time: '2026-12-25T03:56:00.460Z', status: 'pending', actor_id: A, actor_name: 'Lê Văn Thử', note: 'Tạo đơn' }]) }), d('LR2', B, 'Phạm Thị Minh Họa', '05/03/2027', '05/03/2027', 0.5, 'pending', ['morning', '', ''])];
  as.throws(() => m.chay('chepNghiPhep()'), /SHEET_CU/); m.props.SHEET_CU = CU;
  m.themNgoai(CU, { EMPLOYEES: nguoi, HOLIDAY_SETTINGS: le, LEAVE_REQUESTS: [...don, d('LR3', '000000000044', 'Ai Đó', '05/03/2027', '05/03/2027', 1, 'pending')] });
  const truoc = JSON.stringify(m.doc('NhanSu')); as.throws(() => m.chay('chepNghiPhep()'), /CHƯA CHÉP/); as.equal(JSON.stringify(m.doc('NhanSu')), truoc); as.equal(m.doc('DonNghi').length, 0);
  m.themNgoai(CU, { EMPLOYEES: nguoi, HOLIDAY_SETTINGS: le, LEAVE_REQUESTS: don });
  m.chay('chepNghiPhep()'); as.ok(m.log.some(x => x.startsWith('Số phép')), m.log.join()); as.ok(m.log.some(x => x.includes('#REF!')));
  const x = m.doc('DonNghi')[0]; as.deepEqual([x.DonVi, x.NguoiDuyet, x.NguoiXacNhan, m.doc('DonNghi')[1].Buoi], [PQ, 'TD003', '', 'SANG']);
  as.ok(!/\d{12}/.test(JSON.stringify([m.doc('DonNghi'), m.doc('NhanSu'), m.log])), 'CCCD lọt sang');
  const q = m.duoc('npTrang', { nam: 2026 }, m.vao('thu')); as.deepEqual([q.quy.tieuChuan, q.quy.daDung, q.don[0].lyDo, q.don[0].traPhep.tt], [14, 1.5, '=1+1', 'DONG_Y']);
  m.duoc('npTao', { tuNgay: '2027-04-01', denNgay: '2027-04-01', lyDo: 'thử' }, m.vao('thu')); m.chay('chepNghiPhep()'); as.equal(m.doc('DonNghi').length, 2);
  m.chay('moNghiPhepChinhThuc()'); as.throws(() => m.chay('chepNghiPhep()'), /chính thức/);
  m.duoc('npTao', { tuNgay: '2027-04-01', denNgay: '2027-04-01', lyDo: 'thật' }, m.vao('thu')); as.equal(m.mail.at(-1).to, 'tp@example.com');
});

test('thời gian kỳ: mặc định 25 đến 10 tháng sau, HR cài riêng từng tháng', () => {
  const m = dung('2027-01-20T10:00:00+07:00'), hr = m.vao('hr'), K = 'TD006|' + PQ + '|HCHTPV', nop = (t = '2027-01') => ({ thang: t, viTri: K, diem: DIEM, thuong: 0 });
  let daVao = false;
  const luc = g => { m.gio = g + 'T10:00:00+07:00'; m.tk = {}; m.cache = {}; Object.assign(m.mkTam, { thu: 'mat-khau-moi-1' }, daVao ? { truongphong: 'mat-khau-moi-1' } : {}); }, nha = () => m.duoc('trangChu', {}, m.vao('thu'));
  as.deepEqual([nha().thang.length, nha().sapMo.moTu, nha().sapMo.hanNop, nha().sapMo.hanDuyet], [0, '2027-01-25', '2027-02-10', '2027-02-15']);
  m.hong('nopPhieu', nop(), m.vao('thu'), 'CHUA_MO'); m.hong('nhac', { thang: '2027-01' }, hr, 'CHUA_MO');
  m.duoc('luuKy', { thang: '2027-01', moTu: '2027-01-20', hanNop: '2027-02-05', hanDuyet: '2027-02-28' }, hr);
  as.equal(m.doc('KyDanhGia')[0].MoTu, '2027-01-20'); as.equal(nha().thang[0].ky.nhan, 'MO');
  m.hong('luuKy', { thang: '2027-01', moTu: '2026-12-31', hanNop: '2027-02-05', hanDuyet: '2027-02-28' }, hr, 'SAI');
  m.hong('luuKy', { thang: '2027-01', moTu: '2027-02-06', hanNop: '2027-02-05', hanDuyet: '2027-02-28' }, hr, 'SAI');
  luc('2027-02-05'); m.duoc('nopPhieu', nop(), m.vao('thu'));
  luc('2027-02-06'); m.hong('nopPhieu', nop(), m.vao('thu'), 'HET_HAN'); as.equal(nha().thang[0].ky.nhan, 'HET');
  const tp = m.vao('truongphong'), p = m.duoc('dsCham', {}, tp); daVao = true; as.equal(p.ky.thang, '2027-01');
  m.duoc('duyetTatCa', { thang: '2027-01', ids: p.phieu.map(x => x.id) }, tp);                    // hết hạn nộp vẫn duyệt được
  as.equal(m.duoc('layPhieu', { thang: '2027-01', viTri: K }, m.vao('thu')).phieu.trangThai, 'DA_DUYET');
  luc('2027-02-25'); m.duoc('nopPhieu', nop('2027-02'), m.vao('thu')); as.equal(m.duoc('dsCham', {}, m.vao('truongphong')).ky.thang, '2027-02');
  luc('2027-12-31'); m.duoc('nopPhieu', nop('2027-12'), m.vao('thu')); luc('2028-01-10'); m.duoc('nopPhieu', nop('2027-12'), m.vao('thu')); luc('2028-01-11'); m.hong('nopPhieu', nop('2027-12'), m.vao('thu'), 'HET_HAN');
});

// ---------- HR đơn vị và HR tổng ----------
const T1 = '2027-01', dungDV = gio => dung(gio, duLieuDonVi);

test('HR đơn vị: chỉ thấy và sửa được đơn vị mình', () => {
  const m = dungDV(), a = m.vao('hrbma'), d = m.vao('hrpd'), tong = m.vao('hr');
  const ma = t => m.duoc('dsNhanSu', {}, t).nguoi.map(n => n.ma).sort();
  as.deepEqual(ma(a), ['TD002', 'TD007', 'TD008']); as.deepEqual(ma(d), ['TD003', 'TD004', 'TD005', 'TD006', 'TD009']); as.equal(ma(tong).length, 9);
  m.hong('datLaiMatKhau', { ma: 'TD006' }, a, 'CAM'); m.duoc('datLaiMatKhau', { ma: 'TD007' }, a);
  m.hong('datLaiMatKhau', { ma: 'TD004' }, d, 'CAM');                                   // tài khoản HR tổng
  const n = { ma: 'TD007', hoTen: 'Phạm Thị Minh Họa', tenDangNhap: 'minhhoa', email: '', ngayVaoLam: '', donVi: BC };
  m.duoc('luuNguoi', n, a); m.hong('luuNguoi', { ...n, donVi: PQ }, a, 'CAM'); m.hong('luuNguoi', { ...n, ma: 'TD006', tenDangNhap: 'thu' }, a, 'CAM'); m.hong('luuNguoi', { ...n, ma: '', donVi: 'Đơn vị lạ' }, a, 'CAM');
  m.hong('luuNguoi', { ...n, ma: 'TD004', tenDangNhap: 'chiem', donVi: PQ }, d, 'CAM');
  const v = { ma: 'TD007', donVi: BC, chucDanh: 'Giảng viên', vaiTro: 'Nhân viên', loaiPhieu: 'GV', khoaCu: 'TD007|' + BC + '|GV' };
  m.duoc('luuViTri', v, a);
  ['HR', 'HR tổng'].forEach(x => m.hong('luuViTri', { ...v, vaiTro: x }, a, 'CAM'));      // không tự cấp quyền HR
  m.hong('luuViTri', { ...v, donVi: PQ }, a, 'CAM'); m.hong('luuViTri', { ...v, ma: 'TD006', loaiPhieu: 'HCHTPV', khoaCu: '' }, a, 'CAM');
  m.hong('luuViTri', { ...v, nguoiCham: 'TD003' }, a, 'CAM'); m.duoc('luuViTri', { ...v, nguoiCham: 'TD003' }, tong); m.duoc('luuViTri', { ...v, nguoiCham: 'TD003', chucDanh: 'Trợ giảng' }, a);
  m.hong('xoaViTri', { khoa: 'TD006|' + PQ + '|HCHTPV' }, a, 'CAM'); m.hong('xoaViTri', { khoa: 'TD008|' + BC + '|HCHTPV' }, a, 'CAM');
  m.hong('luuViTri', { ma: 'TD008', donVi: BC, chucDanh: 'x', vaiTro: 'Nhân viên', loaiPhieu: 'HCHTPV', khoaCu: 'TD008|' + BC + '|HCHTPV' }, a, 'CAM');
  ['namXem', 'namSaoLuu', 'namDon', 'luuNgayNghi', 'xoaNgayNghi'].forEach(h => m.hong(h, { nam: 2026 }, a, 'CAM'));
  as.equal(m.duoc('dsNgayNghi', {}, a).suaDuoc, false);
  as.ok(m.duoc('nhatKy', {}, a).every(x => ['Nhân Sự Bộ Môn', 'Phạm Thị Minh Họa', 'Phó Hiệu Trưởng Mẫu'].includes(x.hoTen)));
  as.ok(m.duoc('nhatKy', {}, tong).some(x => x.hoTen === 'Nhân Sự Phòng D'));
});

test('HR đơn vị: thời gian, khóa sổ, nhắc, báo cáo riêng; HR tổng khóa chung', () => {
  const m = dungDV(), a = m.vao('hrbma'), d = m.vao('hrpd'), tong = m.vao('hr'), G = 'TD007|' + BC + '|GV', K = 'TD006|' + PQ + '|HCHTPV';
  const nop = (khoa) => ({ thang: T1, viTri: khoa, diem: DIEM, thuong: 0 }), ngay = { moTu: '2027-01-25', hanNop: '2027-02-03', hanDuyet: '2027-02-04' };
  m.duoc('nopPhieu', nop(G), m.vao('minhhoa')); m.duoc('nopPhieu', nop(K), m.vao('thu'));
  as.deepEqual(m.duoc('theoDoi', { thang: T1 }, a).donVi.map(x => x.donVi), [BC]); m.hong('theoDoi', { thang: T1, donVi: PQ }, a, 'CAM');
  as.deepEqual(m.duoc('baoCao', { thang: T1 }, d).dong.map(p => p.ma), ['TD006']); as.equal(m.duoc('baoCao', { thang: T1 }, tong).dong.length, 2); m.hong('baoCao', { thang: T1, donVi: BC }, d, 'CAM');
  m.duoc('luuKy', { thang: T1, ...ngay }, a); m.hong('luuKy', { thang: T1, donVi: PQ, ...ngay }, a, 'CAM');
  as.equal(m.duoc('layPhieu', { thang: T1, viTri: G }, m.vao('minhhoa')).ky.hanNop, '2027-02-03'); as.equal(m.duoc('layPhieu', { thang: T1, viTri: K }, m.vao('thu')).ky.hanNop, '2027-02-10');
  m.duoc('luuKy', { thang: T1, moTu: '2027-01-25', hanNop: '2027-02-08', hanDuyet: '2027-02-20' }, tong);            // đổi chung: nơi đặt riêng giữ nguyên
  as.deepEqual([BC, PQ].map(x => m.duoc('theoDoi', { thang: T1, donVi: x }, tong).ky.hanNop), ['2027-02-03', '2027-02-08']);
  m.mail.length = 0; m.duoc('nhac', { thang: T1 }, d); as.deepEqual(m.mail.map(x => x.to).sort(), ['hr@example.com', 'hrpd@example.com', 'tp@example.com', 'vd@example.com']);
  m.duoc('khoaKy', { thang: T1 }, a);
  m.hong('nopPhieu', nop(G), m.vao('minhhoa'), 'DA_KHOA'); m.duoc('nopPhieu', nop(K), m.vao('thu'));
  const pht = m.vao('phohieutruong'), p = m.duoc('dsCham', { thang: T1 }, pht).phieu.find(x => x.ma === 'TD007');
  as.equal(p.khoaSo, true); m.hong('duyet', { id: p.id, thuong: 0, diem: 86 }, pht, 'DA_KHOA'); as.equal(m.duoc('duyetTatCa', { thang: T1, ids: [p.id] }, pht).daDuyet, 0);
  m.duoc('khoaKy', { thang: T1 }, tong); m.hong('nopPhieu', nop(K), m.vao('thu'), 'DA_KHOA');
  m.hong('moKy', { thang: T1, lyDo: 'x' }, d, 'CAM'); m.duoc('moKy', { thang: T1, lyDo: 'x' }, tong);
  m.duoc('nopPhieu', nop(K), m.vao('thu')); m.hong('nopPhieu', nop(G), m.vao('minhhoa'), 'DA_KHOA');                  // đơn vị tự khóa thì vẫn khóa
  m.duoc('moKy', { thang: T1, lyDo: 'x' }, a); m.duoc('nopPhieu', nop(G), m.vao('minhhoa'));
  as.equal(m.duoc('dsCham', { thang: T1 }, m.vao('hrpd')).phieu.length, 0);
});

test('nghỉ phép: HR đơn vị xử lý đơn vị mình, HR tổng xử lý đơn của HR đơn vị, đơn của HR tổng không bị treo', () => {
  const m = dungDV('2027-01-20T10:00:00+07:00'), a = m.vao('hrbma'), d = m.vao('hrpd'), tong = m.vao('hr'), tp = m.vao('truongphong');
  const tao = (ten, ngay) => { m.duoc('npTao', { tuNgay: ngay, denNgay: ngay, lyDo: 'x' }, m.vao(ten)); return m.duoc('npTrang', { nam: 2026 }, m.vao(ten)).don.find(x => x.tu === ngay).id; };
  const tt = ten => m.duoc('npTrang', { nam: 2026 }, m.vao(ten)).don[0].trangThai;
  const id = tao('thu', '2027-03-01');
  m.hong('npDuyet', { id, dongY: true }, a, 'CAM');
  m.mail.length = 0; m.duoc('npDuyet', { id, dongY: true }, tp); as.deepEqual(m.mail.map(x => x.to), ['hrpd@example.com']);   // chỉ HR đơn vị nhận
  as.deepEqual([m.duoc('npHR', {}, a).don.length, m.duoc('npHR', {}, d).don.length, m.duoc('npHR', {}, tong).don.length], [0, 1, 1]);
  as.deepEqual(m.duoc('npHR', {}, a).quy.map(x => x.ma), ['TD002', 'TD007', 'TD008']);
  as.deepEqual([a, d, tong].map(t => m.duoc('trangChu', {}, t).nghiPhep.choHR), [0, 1, 0]);
  m.hong('npXacNhan', { id, dongY: true }, a, 'CAM'); m.duoc('npXacNhan', { id, dongY: true }, d);
  m.duoc('npTra', { id, kieu: 'TOAN_BO', lyDo: 'x' }, m.vao('thu')); m.hong('npXuLyTra', { id, dongY: true }, a, 'CAM'); m.duoc('npXuLyTra', { id, dongY: true }, tong);
  const h = tao('hrpd', '2027-03-02'); m.mail.length = 0; m.duoc('npDuyet', { id: h, dongY: true }, tp);
  as.ok(m.mail.some(x => x.to === 'hr@example.com')); m.hong('npXacNhan', { id: h, dongY: true }, d, 'CAM'); as.equal(m.duoc('trangChu', {}, tong).nghiPhep.choHR, 1); m.duoc('npXacNhan', { id: h, dongY: true }, tong);
  // HR tổng: đơn vị có HR riêng thì HR đó xác nhận
  const t = tao('hr', '2027-03-03'); m.duoc('npDuyet', { id: t, dongY: true }, tp); as.equal(tt('hr'), 'DA_DUYET'); m.duoc('npXacNhan', { id: t, dongY: true }, d);
  // không còn HR nào khác: trưởng đơn vị duyệt là xong, trả phép hoàn ngay và báo trưởng đơn vị
  const m2 = dungNP(), i2 = (m2.don('hr', '2027-03-01'), m2.donCua('hr')[0].id); m2.duoc('npDuyet', { id: i2, dongY: true }, m2.vao('truongphong'));
  as.deepEqual([m2.donCua('hr')[0].trangThai, m2.quy('hr').daDung], ['DA_XAC_NHAN', 1]);
  m2.mail.length = 0; as.equal(m2.duoc('npTra', { id: i2, kieu: 'TOAN_BO', lyDo: 'x' }, m2.vao('hr')).xong, true); as.equal(m2.quy('hr').daDung, 0); as.equal(m2.mail[0].to, 'tp@example.com');
});

test('trưởng đơn vị chưa khai cấp trên: phiếu ghi nhận đã nộp, đơn nghỉ tự duyệt rồi HR đơn vị xác nhận', () => {
  const m = dung('2027-01-26T10:00:00+07:00', () => { const d = duLieuDonVi(); d.ViTri = d.ViTri.filter(r => r[2] !== BGH).map(r => r[0] === 'TD003' ? [...r.slice(0, 6), '', ''] : r); return d; });
  as.equal(m.nop('truongphong', 'TD003', PQ, 'HCHTPV').trangThai, 'CAP_TREN');
  m.duoc('npTao', { tuNgay: '2027-03-01', denNgay: '2027-03-01', lyDo: 'x' }, m.vao('truongphong'));
  as.equal(m.duoc('npHR', {}, m.vao('hrpd')).don[0].trangThai, 'DA_DUYET');
});
