'use strict';
(function () {
  const $ = (s, g = document) => g.querySelector(s);
  const app = $('#app'), hop = $('#hop'), khungBao = $('#bao');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const so = n => n === '' || n == null ? '' : String(n).replace('.', ',');
  const ngay = s => String(s || '').slice(0, 10).split('-').reverse().join('/');
  const tenThang = t => t.slice(5) + '/' + t.slice(0, 4);
  const xepLoai = t => t >= 90 ? 'A+' : t >= 70 ? 'A' : t >= 50 ? 'B' : 'C';
  const khongDau = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const demTu = s => (s.trim().match(/\S+/g) || []).length;
  const ma = encodeURIComponent;
  const TEN_LOAI = { GV: 'Giảng viên, NCV, trợ giảng', HCHTPV: 'Hành chính, hỗ trợ, phục vụ' };
  const TRANG_THAI = { CHO_DUYET: ['Chờ duyệt', 'v'], DA_DUYET: ['Đã duyệt', 'x'], TU_DUYET: ['Đã nộp', 'x'], CAP_TREN: ['Đã nộp cấp trên', 'x'] };
  const TAT_CA_MUC = MAU_PHIEU.GV.phan.flatMap(p => p.muc.map(m => m.k));

  const kho = {
    lay(k, noi = sessionStorage) { try { return JSON.parse(noi.getItem(k)); } catch { return null; } },
    ghi(k, v, noi = sessionStorage) { try { v == null ? noi.removeItem(k) : noi.setItem(k, JSON.stringify(v)); } catch { /* trình duyệt chặn thì bỏ qua */ } }
  };
  let token = kho.lay('token'), toi = null, luot = 0;

  // ---------- Gọi máy chủ ----------
  async function goi(hanhDong, duLieu = {}) {
    let kq;
    try {
      const r = await fetch('/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hanhDong, duLieu, token }) });
      kq = await r.json();
    } catch { throw new Error('Không kết nối được. Vui lòng kiểm tra mạng rồi thử lại.'); }
    if (kq.ok) return kq.duLieu;
    const e = new Error(kq.loi); e.ma = kq.ma;
    if (kq.ma === 'HET_PHIEN' && token) { thoat(); bao(kq.loi, true); }
    throw e;
  }
  let hen;
  function bao(t, xau) { khungBao.textContent = t; khungBao.className = xau ? 'do' : ''; clearTimeout(hen); hen = setTimeout(() => { khungBao.textContent = ''; }, xau ? 7000 : 3500); }
  /** Chạy một việc của nút bấm: khóa nút trong lúc chờ, báo lỗi nếu có */
  async function lam(nut, viec, noiLoi) {
    if (nut && nut.disabled) return;
    if (nut) { nut.disabled = true; nut.setAttribute('aria-busy', 'true'); }
    if (noiLoi) noiLoi.textContent = '';
    try { return await viec(); }
    catch (e) { if (noiLoi && noiLoi.isConnected) noiLoi.textContent = e.message; else bao(e.message, true); }
    finally { if (nut) { nut.disabled = false; nut.removeAttribute('aria-busy'); } }
  }
  function thoat() {
    token = null; toi = null; kho.ghi('token', null); hop.close();
    try { Object.keys(localStorage).filter(k => k.startsWith('nhap:')).forEach(k => localStorage.removeItem(k)); } catch { /* bỏ qua */ }
    if (location.hash) history.replaceState(null, '', location.pathname);
    dangNhap();
  }

  // ---------- Hộp thoại ----------
  /** Mở hộp thoại; `gui(dữ liệu form)` chạy khi bấm nút chính, đóng lại khi xong */
  function moHop(html, gui, nut = 'Lưu', lop = '') {
    hop.innerHTML = `<form method="dialog">${html}<p class="loi" role="alert"></p><div class="doi"><button type="button" data-dong>${gui ? 'Hủy' : 'Đóng'}</button>${gui ? `<button class="chinh ${lop}">${nut}</button>` : ''}</div></form>`;
    $('[data-dong]', hop).onclick = () => hop.close();
    $('form', hop).onsubmit = e => {
      e.preventDefault();
      if (gui) lam($('button.chinh', hop), async () => { await gui(Object.fromEntries(new FormData(e.target))); hop.close(); }, $('.loi', hop));
    };
    hop.className = '';
    if (!hop.open) hop.showModal();
  }
  const o = (ten, nhan, giaTri = '', them = '') => `<div class="o"><label for="f-${ten}">${nhan}</label><input id="f-${ten}" name="${ten}" value="${esc(giaTri)}" ${them}></div>`;
  const chon = (ten, nhan, ds, giaTri = '') => `<div class="o"><label for="f-${ten}">${nhan}</label><select id="f-${ten}" name="${ten}">${tuyChon(ds, giaTri)}</select></div>`;
  const tuyChon = (ds, giaTri) => ds.map(x => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}"${String(v) === String(giaTri) ? ' selected' : ''}>${esc(t)}</option>`; }).join('');

  // ---------- Đăng nhập ----------
  const LOGO = 'https://lh3.googleusercontent.com/d/1O9wKINWz8OJdXAEOzr2q4Lk6OHdTS7Sl';
  function khungDN(html, gui) {
    app.className = '';
    app.innerHTML = `<div class="dn"><section class="dn-trai" aria-label="Giới thiệu hệ thống">
        <div class="dn-hieu"><img src="${LOGO}" alt="" width="76" height="76"><div><p>ĐẠI HỌC Y DƯỢC TP. HỒ CHÍ MINH</p><strong>PHÒNG TỔ CHỨC - NHÂN SỰ</strong></div></div>
        <div class="dn-ten"><h1>HỆ THỐNG ĐÁNH GIÁ<br>VÀ NGHỈ PHÉP</h1><p>Viên chức – Người lao động</p>
          <ul><li>Đánh giá hiệu quả công việc hằng tháng</li><li>Tạo đơn, duyệt và theo dõi nghỉ phép</li><li>Tổng hợp báo cáo theo đơn vị</li></ul></div>
        <p class="dn-chan">Phòng Tổ chức - Nhân sự</p></section>
      <main class="dn-phai"><div><form>${html}</form><p class="dn-cuoi">Giảng viên, nghiên cứu viên, trợ giảng<br>Hành chính, hỗ trợ, phục vụ</p></div></main></div>`;
    const f = $('form', app), logo = $('.dn-hieu img', app);
    logo.onerror = () => { logo.hidden = true; };
    f.onsubmit = e => { e.preventDefault(); lam($('button.chinh', f), () => gui(Object.fromEntries(new FormData(f))), $('.loi', f)); };
    if (matchMedia('(min-width: 761px)').matches) $('input', f).focus();
  }
  function dangNhap() {
    khungDN(`<div><h2>Đăng nhập</h2><p class="phu">Dùng chung cho đánh giá công việc và nghỉ phép.</p></div>
      ${o('tenDangNhap', 'Tên đăng nhập', '', 'autocomplete="username" autocapitalize="none" placeholder="Nhập tên đăng nhập" required')}
      ${o('matKhau', 'Mật khẩu', '', 'type="password" autocomplete="current-password" placeholder="Nhập mật khẩu" required')}
      <p class="loi" role="alert"></p><button class="chinh rong">Đăng nhập</button>`, async d => tiep(await goi('dangNhap', d)));
  }
  function tiep(r) {
    if (r.buoc === 'doiMatKhau') return khungDN(`<div><h2>Đặt mật khẩu mới</h2><p class="phu">Bạn đang dùng mật khẩu mặc định. Hãy đặt mật khẩu riêng của bạn, ít nhất 8 ký tự.</p></div>
      ${o('moi', 'Mật khẩu mới', '', 'type="password" autocomplete="new-password" minlength="8" required')}${o('moi2', 'Nhập lại mật khẩu mới', '', 'type="password" autocomplete="new-password" required')}
      <p class="loi" role="alert"></p><button class="chinh rong">Lưu và vào hệ thống</button>`, async d => { haiLan(d); tiep(await goi('doiMatKhau', { ve: r.ve, moi: d.moi })); });
    token = r.token; kho.ghi('token', token);
    return veTrang();
  }
  function haiLan(d) { if (d.moi !== d.moi2) throw new Error('Hai lần nhập mật khẩu mới không giống nhau'); }

  // ---------- Khung trang ----------
  const trangCon = (lui, tieuDe, phu, than) => `<header class="dau-trang"><div><a class="lui" href="${lui}">Quay lại</a><h1>${tieuDe}</h1>${phu ? `<p class="phu">${phu}</p>` : ''}</div></header><main class="than">${than}</main>`;
  const MENU_HR = [['hr', 'Đánh giá'], ['hr/nhansu', 'Nhân sự'], ['hr/baocao', 'Báo cáo'], ['hr/nghiphep', 'Nghỉ phép'], ['hr/ngaynghi', 'Ngày lễ, nghỉ hè'], ['hr/nhatky', 'Nhật ký'], ['hr/nam', 'Kết thúc năm'], ['', 'Trang cá nhân']];
  const trangHR = (hienTai, than) => `<div class="hr"><nav aria-label="Menu chính"><div><h2>${toi.laTong ? 'HR tổng' : 'HR đơn vị'}</h2><p>${esc(toi.laTong ? 'Tất cả đơn vị' : toi.dvHR.join(', '))}</p></div>${MENU_HR.filter(([h]) => toi.laTong || h !== 'hr/nam').map(([h, t]) => `<a href="#/${h}"${h === hienTai ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav><main>${than}</main></div>`;
  const nhanTT = p => { const [t, l] = TRANG_THAI[p.trangThai] || ['', 'p']; return `<span class="nhan-tt ${l}">${t}</span>`; };

  // ---------- Trang chủ ----------
  async function trangChu(ve) {
    const d = await goi('trangChu'); toi = d.nguoi;
    const gan = d.ganDay.map(p => `<div class="hang ke"><div><div class="dam">Tháng ${tenThang(p.thang)}</div><div class="phu nho">${esc(p.donVi)}</div></div>
      <div class="phai">${p.loaiDuyet ? `<div class="dam">Loại ${p.loaiDuyet}</div><div class="phu nho">${so(p.diemDuyet)} điểm</div>` : nhanTT(p)}</div></div>`).join('');
    const the = d.thang.map(t => {
      const con = t.viTri.filter(v => !v.phieu).length;
      const mo = t.ky.nhan === 'MO';
      if (!mo && !con) return '';
      return `<section class="the"><div><h2>Đánh giá tháng ${tenThang(t.ky.thang)}</h2><p class="phu">${mo ? `Nộp từ ${ngay(t.ky.moTu)} đến hết ${ngay(t.ky.hanNop)}.${con ? '' : ' Bạn đã nộp đủ.'}` : `Đã hết hạn nộp ngày ${ngay(t.ky.hanNop)}. Cần nộp trễ, vui lòng liên hệ HR.`}</p></div><div>${t.viTri.map(v => {
        const link = `#/phieu/${t.ky.thang}/${ma(v.khoa)}`, p = v.phieu;
        return `<div class="hang ke"><div><div class="dam">${esc(v.donVi)}</div><div class="phu nho">${esc(v.chucDanh)}, phiếu ${v.loaiPhieu}</div></div>
          ${p ? `<div class="phai">${nhanTT(p)}<br><a class="nho" href="${link}">Xem phiếu</a></div>` : mo ? `<a class="nut chinh" href="${link}">Làm phiếu</a>` : '<span class="phu nho">Chưa nộp</span>'}</div>`;
      }).join('') || '<p class="phu">Bạn chưa được gán vị trí đánh giá nào. Vui lòng liên hệ HR.</p>'}</div></section>`;
    }).join('');
    ve(`<header class="dau"><div><div><p>Xin chào</p><h1>${esc(toi.hoTen)}</h1></div><button class="chu" data-thoat>Đăng xuất</button></div></header>
      <main class="than">${Object.keys(d.choDuyet).map(t => `<a class="the vang" href="#/duyet/${t}"><span><span class="dam">${d.choDuyet[t]} phiếu chờ bạn duyệt</span><br><span class="nho">Tháng ${tenThang(t)}</span></span><span class="dam">Xem</span></a>`).join('')}
      ${d.nghiPhep ? theNghiPhep(d.nghiPhep) : ''}
      ${the}${d.sapMo && !d.thang.some(t => t.ky.nhan === 'MO') ? `<section class="the"><h2>Đánh giá tháng ${tenThang(d.sapMo.thang)}</h2><p class="phu">Mở từ ${ngay(d.sapMo.moTu)}, nộp đến hết ${ngay(d.sapMo.hanNop)}.</p></section>` : ''}
      ${gan ? `<section class="the"><div class="hang"><h2>Kết quả gần đây</h2><a href="#/lichsu">Xem tất cả</a></div><div>${gan}</div></section>` : ''}
      <div class="nhom">${toi.laNguoiCham ? '<a class="nut" href="#/duyet">Duyệt phiếu</a>' : ''}${toi.laHR ? '<a class="nut" href="#/hr">Trang HR</a>' : ''}<button data-doi-mk>Đổi mật khẩu</button></div></main>`);
  }

  async function lichSu(ve) {
    const ds = await goi('lichSu');
    ve(trangCon('#/', 'Lịch sử đánh giá', '', ds.length ? `<section class="the"><div>${ds.map(p => `<div class="hang ke"><div><a class="dam" href="#/phieu/${p.thang}/${ma(p.khoa)}">Tháng ${tenThang(p.thang)}</a><div class="phu nho">${esc(p.donVi)}, tự chấm ${so(p.tong)} (${p.loai})</div>${p.ghiChuDuyet ? `<div class="nho giu-dong">Ghi chú: ${esc(p.ghiChuDuyet)}</div>` : ''}</div>
      <div class="phai">${p.loaiDuyet ? `<div class="dam">Loại ${p.loaiDuyet}</div><div class="phu nho">${so(p.diemDuyet)} điểm</div>` : nhanTT(p)}</div></div>`).join('')}</div></section>` : '<p class="phu">Chưa có phiếu nào.</p>'));
  }

  // ---------- Phiếu tự đánh giá ----------
  async function phieu(ve, thang, viTri) {
    const d = await goi('layPhieu', { thang, viTri }), mau = MAU_PHIEU[d.loaiPhieu], p = d.phieu;
    if (!d.suaDuoc) {
      return ve(trangCon('#/', 'Phiếu tháng ' + tenThang(thang), esc(d.donVi + ', ' + d.chucDanh),
        p ? tomTat(p, true) + ketQua(p) : `<p class="phu">${{ KHOA: 'Tháng này đã khóa sổ.', CHUA: `Kỳ này mở từ ${ngay(d.ky.moTu)}.`, HET: `Đã hết hạn nộp ngày ${ngay(d.ky.hanNop)}. Cần nộp trễ, vui lòng liên hệ HR.` }[d.ky.nhan] || 'Bạn không còn giữ vị trí này.'}</p>`));
    }
    const kNhap = 'nhap:' + (toi ? toi.ma : '') + ':' + thang + ':' + viTri;
    const goc = p ? { diem: p.diem, thuong: p.thuong, moTaThuong: p.moTaThuong, canCu: p.canCu } : { diem: {}, thuong: 0, moTaThuong: '', canCu: '' };
    const nhap = toi && kho.lay(kNhap, localStorage);
    const s = Object.assign(goc, nhap || {});
    let buoc = 0, thieu = false;
    const phan = mau.phan, cuoi = phan.length;
    const luu = () => { if (toi) kho.ghi(kNhap, s, localStorage); };
    const tinh = () => {
      const tong = m => m.reduce((a, x) => a + (s.diem[x.k] || 0), 0);
      const p2 = tong(phan[cuoi - 1].muc), p1 = phan.slice(0, -1).reduce((a, x) => a + tong(x.muc), 0);
      const da = TAT_CA_MUC.filter(k => s.diem[k] !== undefined).length;
      return { p1, p2, da, du: da === TAT_CA_MUC.length, tong: Math.min(100, p1 + p2 + s.thuong) };
    };
    ve(`<header class="dau-trang"><div><div class="hang"><a class="lui" href="#/">Quay lại</a><span class="phu nho" id="dem"></span></div>
      <h1>Tự đánh giá tháng ${tenThang(thang)}</h1><p class="phu">${esc(d.donVi)}, ${esc(d.chucDanh)}. Mẫu ${TEN_LOAI[d.loaiPhieu].toLowerCase().replace('ncv', 'NCV')}</p><div class="buoc" id="buoc"></div></div></header>
      <main class="than phieu" id="than"></main><div class="day"><div><div><span class="phu nho">Tổng điểm</span><b class="so" id="tong"></b></div><button class="chinh" id="tiep"></button></div></div>`);
    const than = $('#than'), nut = $('#tiep');

    const veDau = () => {
      const t = tinh();
      $('#dem').textContent = `Đã chấm ${t.da}/${TAT_CA_MUC.length} mục`;
      $('#tong').textContent = so(t.tong) + '/100';
      $('#buoc').innerHTML = [...phan.map(x => x.ten), 'Gửi'].map((ten, i) => `<button data-buoc="${i}" aria-label="Phần ${ten}"${i === buoc ? ' aria-current="step"' : ''} class="${i < cuoi && phan[i].muc.every(m => s.diem[m.k] !== undefined) ? 'du' : ''}">${ten}</button>`).join('');
      nut.textContent = buoc < cuoi ? 'Phần tiếp theo' : p ? 'Gửi lại phiếu' : 'Gửi phiếu';
    };
    const veMuc = m => `<div class="the muc${thieu && s.diem[m.k] === undefined ? ' thieu' : ''}" data-muc="${m.k}">${m.nhom ? `<div class="nhom-ten">${esc(m.nhom)}</div>` : ''}<div><b>${m.so}</b> ${esc(m.chu)}</div>
      ${m.ghiChu.map(g => `<div class="phu nho">${esc(g)}</div>`).join('')}
      ${m.muc ? `<select aria-label="${esc(m.chu)}" data-chon="${m.k}"><option value="">Chọn mức đạt được</option>${tuyChon(m.diem.map((v, i) => [v, m.muc[i][0].toUpperCase() + m.muc[i].slice(1) + ': ' + so(v) + ' điểm']), s.diem[m.k] ?? 'x')}</select>`
        : `<div class="chip">${m.diem.map(v => `<button type="button" data-diem="${v}" aria-pressed="${s.diem[m.k] === v}" aria-label="${so(v)} điểm">${so(v)}</button>`).join('')}</div>`}</div>`;
    const veThan = () => {
      if (buoc < cuoi) { than.innerHTML = `<h2>${esc(phan[buoc].tieuDe)}</h2>` + phan[buoc].muc.map(veMuc).join(''); return; }
      than.innerHTML = `<h2>III. Điểm thưởng (khuyến khích) và gửi phiếu</h2>
        <div class="the"><p>${esc(mau.thuong)}</p>${chon('thuong', 'Điểm thưởng đề xuất (tối đa 7)', Array.from({ length: 15 }, (_, i) => [i / 2, so(i / 2) + ' điểm']), s.thuong)}
          <div class="o" id="o-mota"><label for="mota">Mô tả và minh chứng (bắt buộc, tối đa 100 từ)</label><textarea id="mota">${esc(s.moTaThuong)}</textarea><span class="phu nho" id="tu-mota"></span></div></div>
        <div class="the"><div id="tongket"></div></div>
        <div class="the vang" id="o-cancu"><div class="o"><label for="cancu">Căn cứ xác nhận vượt mức (bắt buộc với loại A+, tối đa 100 từ)</label><textarea id="cancu">${esc(s.canCu)}</textarea><span class="nho" id="tu-cancu"></span></div>
          <p class="nho">Mức A+ yêu cầu có ít nhất 30% nhiệm vụ hoàn thành vượt mức yêu cầu.</p></div>
        <p class="phu">${d.cachDuyet === 'TU' ? 'Phiếu này được tự duyệt theo điểm bạn chấm.' : d.cachDuyet === 'TREN' ? 'Phiếu này nộp lên cấp trên.' : 'Sau khi gửi, bạn vẫn sửa được cho đến khi phiếu được duyệt.'}</p><p class="loi" role="alert" id="loi"></p>`;
      veCuoi();
    };
    const veCuoi = () => {
      if (buoc < cuoi) return;
      const t = tinh(), loai = t.du ? xepLoai(t.tong) : 'Chưa chấm đủ';
      $('#o-mota').hidden = !(s.thuong > 0); $('#o-cancu').hidden = loai !== 'A+';
      $('#tu-mota').textContent = demTu(s.moTaThuong) + '/100 từ'; $('#tu-cancu').textContent = demTu(s.canCu) + '/100 từ';
      $('#tongket').innerHTML = [['Phần I', so(t.p1) + '/30'], ['Phần II', so(t.p2) + '/70'], ['Điểm thưởng', so(s.thuong)], ['Tự xếp loại', loai]].map(([a, b]) => `<div class="hang ke"><span>${a}</span><b>${b}</b></div>`).join('');
    };
    const den = i => { buoc = i; veThan(); veDau(); scrollTo(0, 0); };
    $('#buoc').onclick = e => { const b = e.target.closest('[data-buoc]'); if (b) den(Number(b.dataset.buoc)); };
    than.onclick = e => {
      const b = e.target.closest('[data-diem]'); if (!b) return;
      const g = b.closest('[data-muc]'); s.diem[g.dataset.muc] = Number(b.dataset.diem); g.classList.remove('thieu');
      g.querySelectorAll('[data-diem]').forEach(x => x.setAttribute('aria-pressed', x === b)); luu(); veDau();
    };
    than.onchange = e => {
      const k = e.target.dataset.chon;
      if (k) { if (e.target.value === '') delete s.diem[k]; else { s.diem[k] = Number(e.target.value); e.target.closest('.muc').classList.remove('thieu'); } }
      else if (e.target.name === 'thuong') s.thuong = Number(e.target.value); else return;
      luu(); veDau(); veCuoi();
    };
    than.oninput = e => { if (e.target.id === 'mota') s.moTaThuong = e.target.value; else if (e.target.id === 'cancu') s.canCu = e.target.value; else return; luu(); veCuoi(); };
    nut.onclick = () => {
      if (buoc < cuoi) return den(buoc + 1);
      const t = tinh();
      if (!t.du) {
        thieu = true;
        const i = phan.findIndex(x => x.muc.some(m => s.diem[m.k] === undefined));
        den(i); $('.thieu').scrollIntoView({ block: 'center' });
        return bao(`Còn ${TAT_CA_MUC.length - t.da} mục chưa chấm`, true);
      }
      lam(nut, async () => {
        if (s.thuong > 0 && !s.moTaThuong.trim()) throw new Error('Vui lòng mô tả và nêu minh chứng cho điểm thưởng');
        if (xepLoai(t.tong) === 'A+' && !s.canCu.trim()) throw new Error('Vui lòng ghi căn cứ xác nhận vượt mức');
        if (demTu(s.moTaThuong) > 100 || demTu(s.canCu) > 100) throw new Error('Mỗi phần mô tả tối đa 100 từ');
        const r = await goi('nopPhieu', { thang, viTri, ...s });
        kho.ghi(kNhap, null, localStorage);
        bao(`Đã gửi phiếu: ${so(r.tong)} điểm, loại ${r.loai}`);
        location.hash = '#/';
      }, $('#loi'));
    };
    den(0);
    if (nhap) bao('Đã mở lại phần bạn đang làm dở');
  }

  // ---------- Xem phiếu, duyệt phiếu ----------
  function tomTat(p, chiTiet) {
    const phan = MAU_PHIEU[p.loaiPhieu].phan;
    const max = m => m.diem[m.diem.length - 1];
    const dong = (a, b, c) => `<div class="hang ke"><span>${a}</span><b>${so(b)}/${c}</b></div>`;
    const dongMuc = m => `<div class="hang ke nho"><span><b>${m.so}</b> ${esc(m.chu)}</span><b>${so(p.diem[m.k])}/${so(max(m))}</b></div>`;
    const tru = phan.slice(0, -1).flatMap(x => x.muc).filter(m => p.diem[m.k] < max(m));
    const nhom = phan.slice(0, -1).map(x => dong(`<b>${x.ten}</b> ${esc(x.tieuDe.replace(/^\d+\.\s*/, '').split(';')[0].split(',')[0].replace(/\s*\(.*$/, ''))}`, x.muc.reduce((a, m) => a + p.diem[m.k], 0), 10)).join('')
      + phan[phan.length - 1].muc.map((m, i) => dong(`<b>II.${i + 1}</b> ${['Số lượng', 'Tiến độ', 'Chất lượng'][i]}: ${esc(m.muc[m.diem.indexOf(p.diem[m.k])])}`, p.diem[m.k], max(m))).join('');
    return `<section class="the"><div class="hang"><h2>${chiTiet ? 'Tự chấm' : 'Nhân viên tự chấm'}</h2><b>${so(p.tong)}, loại ${p.loai}</b></div><div>${nhom}<div class="hang ke"><span>Điểm thưởng đề xuất</span><b>${so(p.thuong)}</b></div></div>
      ${tru.length ? `<div><p class="dam">Phần I: ${tru.length} mục chưa đạt tối đa</p>${tru.map(dongMuc).join('')}</div>` : '<p class="nhan-tt x">Phần I: đạt điểm tối đa cả 17 mục</p>'}
      <details><summary class="dam">Xem đủ 17 mục phần I</summary><p class="phu nho">Số bên phải là điểm nhân viên tự chấm / điểm tối đa.</p>${phan.slice(0, -1).map(x => `<h3 class="nhom-muc">${x.ten}. ${esc(x.tieuDe.replace(/^\d+\.\s*/, ''))}</h3><div>${x.muc.map(dongMuc).join('')}</div>`).join('')}</details></section>
      ${p.moTaThuong ? `<section class="the"><h2>Mô tả điểm thưởng</h2><p class="giu-dong">${esc(p.moTaThuong)}</p></section>` : ''}
      ${p.canCu ? `<section class="the vang"><h2>Căn cứ vượt mức</h2><p class="giu-dong">${esc(p.canCu)}</p></section>` : ''}`;
  }
  const ketQua = p => `<section class="the xanh"><h2>${p.loaiDuyet ? `Kết quả: ${so(p.diemDuyet)} điểm, loại ${p.loaiDuyet}` : TRANG_THAI[p.trangThai][0]}</h2>${p.ghiChuDuyet ? `<p class="giu-dong">Ghi chú của người chấm: ${esc(p.ghiChuDuyet)}</p>` : ''}</section>`;

  async function dsDuyet(ve, thang) {
    const d = await goi('dsCham', { thang });
    const t = d.ky.thang, cho = d.phieu.filter(p => p.trangThai === 'CHO_DUYET' && !p.khoaSo), aCong = cho.filter(p => p.loai === 'A+').length, nhanh = cho.length - aCong;
    const muc = {};
    [...cho, ...d.phieu.filter(p => !cho.includes(p))].forEach(p => (muc[p.muc] = muc[p.muc] || []).push(p));
    const tab = [...new Set([...d.thangMo, t])].sort().reverse();
    ve(trangCon('#/', 'Duyệt phiếu', `Còn ${cho.length} phiếu chờ duyệt. Hạn duyệt: ${ngay(d.ky.hanDuyet)}`, `
      ${tab.length > 1 ? `<div class="nhom">${tab.map(x => `<a class="nut${x === t ? ' chinh' : ''}" href="#/duyet/${x}">Tháng ${tenThang(x)}</a>`).join('')}</div>` : ''}
      ${d.ky.khoa ? '<div class="the vang">Tháng này đã khóa sổ.</div>' : ''}
      ${Object.entries(muc).map(([m, ds]) => `<h2>${esc(m)}</h2>` + ds.map(p => `<article class="the"><div class="hang"><div><div class="dam">${esc(p.hoTen)}</div><div class="phu nho">${esc(p.chucDanh)}${p.donVi !== m ? ', ' + esc(p.donVi) : ''}, phiếu ${p.loaiPhieu}</div></div>
        <div class="phai"><div class="dam">${so(p.tong)} điểm</div><div class="phu nho">Tự xếp loại ${p.loai}</div></div></div>
        ${p.trangThai === 'CHO_DUYET' && p.khoaSo ? '<span class="nhan-tt v">Chưa duyệt, tháng này đã khóa sổ</span>' : p.trangThai === 'CHO_DUYET' ? `<div class="doi"><a class="nut" href="#/cham/${p.id}">Xem, sửa điểm</a>${p.loai === 'A+' ? '<span class="phu nho">Loại A+ cần mở xem trước khi duyệt</span>' : `<button class="chinh" data-duyet="${p.id}">Duyệt</button>`}</div>`
          : `<div class="hang"><span class="nhan-tt x">Đã duyệt ${so(p.diemDuyet)}, loại ${p.loaiDuyet}</span><span class="nhom"><a href="#/cham/${p.id}">Xem</a>${p.khoaSo ? '' : `<button class="chu" data-bo="${p.id}">Hoàn tác</button>`}</span></div>`}</article>`).join('')).join('') || '<p class="phu">Chưa có phiếu nào được nộp.</p>'}
      ${nhanh > 1 ? `<button class="toi rong" id="tatca">Duyệt ${nhanh} phiếu theo điểm tự chấm</button>${aCong ? `<p class="phu nho">Không gồm ${aCong} phiếu A+, cần mở xem từng phiếu.</p>` : ''}` : ''}
      ${d.chuaNop.length ? `<section class="the"><h2>Chưa nộp (${d.chuaNop.length})</h2><div>${d.chuaNop.map(x => `<div class="hang ke"><span>${esc(x.hoTen)}</span><span class="phu nho phai">${esc(x.donVi)}, ${x.loaiPhieu}</span></div>`).join('')}</div></section>` : ''}`));
    app.querySelectorAll('[data-duyet]').forEach(b => { b.onclick = () => lam(b, async () => {
      const p = d.phieu.find(x => x.id === b.dataset.duyet);
      await goi('duyet', { id: p.id, thuong: p.thuong, diem: p.tong, ghiChu: '', nopLuc: p.nopLuc });
      bao('Đã duyệt phiếu của ' + p.hoTen); await veTrang(true);
    }); });
    app.querySelectorAll('[data-bo]').forEach(b => { b.onclick = () => lam(b, async () => { await goi('boDuyet', { id: b.dataset.bo }); await veTrang(true); }); });
    if ($('#tatca')) $('#tatca').onclick = () => moHop(`<h2>Duyệt ${nhanh} phiếu theo điểm tự chấm?</h2><p>Bạn vẫn hoàn tác được từng phiếu cho đến khi HR khóa sổ.</p>`, async () => {
      const r = await goi('duyetTatCa', { thang: t, ids: cho.map(p => p.id) }); bao(`Đã duyệt ${r.daDuyet} phiếu`); veTrang(true);
    }, 'Duyệt');
  }

  async function cham(ve, id) {
    const { phieu: p, khoa } = await goi('chiTiet', { id }), lui = '#/duyet/' + p.thang;
    const phu = esc(`${p.donVi}, ${p.chucDanh}. Phiếu tháng ${tenThang(p.thang)}`);
    if (khoa || p.trangThai !== 'CHO_DUYET') return ve(trangCon(lui, esc(p.hoTen), phu, tomTat(p) + ketQua(p)));
    let diem = p.tong, thuong = p.thuong;
    ve(trangCon(lui, esc(p.hoTen), phu, tomTat(p) + `<section class="the"><h2>Người chấm</h2>${chon('thuong', 'Điểm thưởng công nhận', Array.from({ length: 2 * Math.max(p.thuong, 0) + 1 }, (_, i) => [i / 2, so(i / 2) + ' điểm']), p.thuong)}
      <div class="hang"><span class="nhan">Điểm duyệt</span><div class="cong"><button data-cong="-0.5" aria-label="Giảm 0,5 điểm">−</button><output id="diem"></output><button data-cong="0.5" aria-label="Tăng 0,5 điểm">+</button></div></div>
      <div class="o"><label for="ghichu" id="n-ghichu"></label><textarea id="ghichu"></textarea></div><p class="loi" role="alert" id="loi"></p></section>`) +
      '<div class="day"><div><div><span class="phu nho">Xếp loại</span><b id="loai"></b></div><button class="chinh" id="duyet"></button></div></div>');
    $('.than').classList.add('phieu');
    const doi = () => diem !== p.tong || thuong !== p.thuong;
    const veDiem = () => {
      $('#diem').textContent = so(diem); $('#loai').textContent = xepLoai(diem);
      $('#n-ghichu').textContent = doi() ? 'Lý do điều chỉnh (bắt buộc)' : 'Ghi chú (không bắt buộc)'; $('#duyet').textContent = doi() ? 'Lưu và duyệt' : 'Duyệt';
    };
    $('#f-thuong').onchange = e => { thuong = Number(e.target.value); diem = Math.min(100, p.kpi + thuong); veDiem(); };
    app.querySelectorAll('[data-cong]').forEach(b => { b.onclick = () => { diem = Math.min(100, Math.max(0, diem + Number(b.dataset.cong))); veDiem(); }; });
    $('#duyet').onclick = e => lam(e.currentTarget, async () => {
      const ghiChu = $('#ghichu').value.trim();
      if (doi() && !ghiChu) { $('#ghichu').focus(); throw new Error('Vui lòng ghi lý do điều chỉnh điểm'); }
      await goi('duyet', { id, thuong, diem, ghiChu, nopLuc: p.nopLuc });
      bao('Đã duyệt phiếu của ' + p.hoTen); location.hash = lui;
    }, $('#loi'));
    veDiem();
  }

  // ---------- Nghỉ phép ----------
  // [nhãn ngắn, màu, nhãn đầy đủ]
  const NP_TT = { CHO_DUYET: ['Chờ duyệt', 'v', 'Chờ trưởng đơn vị duyệt'], DA_DUYET: ['Đã duyệt', 'v', 'Trưởng đơn vị đồng ý, chờ nhân sự'], TU_CHOI: ['Không đồng ý', 'd', 'Trưởng đơn vị không đồng ý'],
    DA_XAC_NHAN: ['Đã xác nhận', 'x', 'Nhân sự đã xác nhận'], HR_TRA_LAI: ['Trả lại', 'd', 'Nhân sự trả lại'], DA_TRA_PHEP: ['Đã trả phép', 'p', 'Đã trả phép toàn bộ'], DA_HUY: ['Đã hủy', 'p', 'Người làm đơn đã hủy'] };
  const NP_BUOC = { CHO_DUYET: 'Gửi đơn, chờ trưởng đơn vị duyệt', DA_DUYET: 'Trưởng đơn vị đồng ý', TU_CHOI: 'Trưởng đơn vị không đồng ý', DA_XAC_NHAN: 'Nhân sự đã xác nhận', HR_TRA_LAI: 'Nhân sự trả lại',
    DA_HUY: 'Hủy đơn', DA_TRA_PHEP: 'Đã trả phép toàn bộ', XIN_TRA: 'Yêu cầu trả phép', DONG_Y_TRA: 'Nhân sự xác nhận hoàn phép', TU_CHOI_TRA: 'Nhân sự từ chối trả phép' };
  const TRA_TT = { CHO: 'Chờ duyệt trả phép', DONG_Y: 'Đã hoàn phép', TU_CHOI: 'Không đồng ý trả phép' };
  const TRA_KIEU = { TOAN_BO: 'Toàn bộ', MOT_PHAN: 'Một phần', NUA_NGAY: 'Nửa ngày' };
  const BUOI = { SANG: 'buổi sáng', CHIEU: 'buổi chiều' };
  const tenNam = y => y + '-' + (y + 1);
  const namCua = iso => Number(iso.slice(0, 4)) - (Number(iso.slice(5, 7)) >= 7 ? 0 : 1);
  const traCho = d => !!d.traPhep && d.traPhep.tt === 'CHO';
  const npTT = (d, dai) => { const t = NP_TT[d.trangThai] || [d.trangThai, 'p', d.trangThai]; return `<span class="nhan-tt ${t[1]}">${t[dai ? 2 : 0]}</span>`; };
  const khoang = d => (d.tu === d.den ? ngay(d.tu) : ngay(d.tu) + ' đến ' + ngay(d.den)) + (d.buoi ? ', ' + BUOI[d.buoi] : '');
  const soNgayChu = d => so(d.soNgay) + (d.buoi === 'SANG' ? ' (sáng)' : d.buoi === 'CHIEU' ? ' (chiều)' : '') + (d.loai === 'BU_HE' ? ', bù hè' : '');
  const bangThu = x => x.chinhThuc ? '' : `<div class="the vang"><p><b>Đang chạy thử.</b> Đơn tạo ở đây chưa có giá trị và sẽ bị xóa. Đơn thật vẫn làm ở trang nghỉ phép hiện tại.</p></div>`;
  const theNghiPhep = n => `<section class="the"><div class="hang"><div><h2>Nghỉ phép năm học ${tenNam(n.quy.nam)}</h2><p class="phu">Còn ${so(n.quy.conLai)} trên ${so(n.quy.tieuChuan)} ngày${n.quy.dangCho ? `, ${so(n.quy.dangCho)} ngày đang chờ duyệt` : ''}${n.chinhThuc ? '' : ' (chạy thử)'}</p></div><a class="nut" href="#/nghiphep">Mở</a></div>
    ${n.choDuyet ? `<div class="hang ke"><span class="dam">${n.choDuyet} đơn nghỉ chờ bạn duyệt</span><a class="nut chinh" href="#/nghiphep/duyet">Duyệt</a></div>` : ''}${n.choHR ? `<div class="hang ke"><span class="dam">${n.choHR} đơn nghỉ chờ HR xử lý</span><a class="nut chinh" href="#/hr/nghiphep">Xem</a></div>` : ''}</section>`;
  const oSo = (nhan, gt, lop = '') => `<div class="the ${lop}"><span class="${lop ? '' : 'phu'}">${nhan}</span><b>${gt}</b></div>`;
  const nutChon = (ten, ds, gt, doc) => `<div class="lua${doc ? ' doc' : ''}" role="radiogroup">${ds.map(([v, t, p]) => `<label><input type="radio" name="${ten}" value="${v}"${v === gt ? ' checked' : ''}><span>${t}${p ? `<small>${p}</small>` : ''}</span></label>`).join('')}</div>`;
  const giaTri = ten => { const x = $(`[name="${ten}"]:checked`, hop); return x ? x.value : ''; };
  const locTT = [['', 'Tất cả trạng thái'], ['CHO_DUYET', 'Chờ trưởng đơn vị duyệt'], ['DA_DUYET', 'Trưởng đơn vị đồng ý, chờ nhân sự'], ['TU_CHOI', 'Trưởng đơn vị không đồng ý'], ['DA_XAC_NHAN', 'Nhân sự đã xác nhận'], ['HR_TRA_LAI', 'Nhân sự trả lại'], ['XIN_TRA', 'Chờ duyệt trả phép'], ['DA_TRA_PHEP', 'Đã trả phép toàn bộ'], ['DA_HUY', 'Đã hủy']];
  const khopTT = (x, tt) => !tt || (tt === 'XIN_TRA' ? traCho(x) : x.trangThai === tt);
  const khopNgay = (x, tu, den) => (!tu || x.den >= tu) && (!den || x.tu <= den);

  /** Bảng đơn; trên điện thoại mỗi dòng tự thành một thẻ */
  function bangDon(ds, nguoi, nut, rong, cung) {
    if (!ds.length) return `<div class="the"><p class="phu">${rong}</p></div>`;
    return `<div class="cuon thanh-the"><table><thead><tr><th>Mã đơn</th>${nguoi ? '<th>Nhân viên</th>' : ''}<th>Từ ngày</th><th>Đến ngày</th><th>Số ngày</th><th>Lý do</th><th>${cung ? 'Người khác nghỉ cùng ngày' : 'Trạng thái'}</th><th>Thao tác</th></tr></thead><tbody>${ds.map(x => `<tr>
      <td data-ten="Mã đơn" class="phu nho">${esc(x.id)}</td>${nguoi ? `<td data-ten="Nhân viên"><div><b>${esc(x.hoTen)}</b><div class="phu nho">${esc(x.donVi)}</div></div></td>` : ''}
      <td data-ten="Từ ngày" class="so">${ngay(x.tu)}</td><td data-ten="Đến ngày" class="so">${ngay(x.den)}</td><td data-ten="Số ngày" class="dam">${soNgayChu(x)}</td><td data-ten="Lý do"><div class="mot-dong">${esc(x.lyDo)}</div></td>
      ${cung ? `<td class="cung ${x.trung ? x.trung.lop : ''}" data-ten="">${x.trung ? x.trung.chu : ''}</td>` : `<td data-ten="Trạng thái"><div>${npTT(x)}${x.traPhep ? `<div class="nho ${traCho(x) ? 'nhan-tt v' : 'phu'}">${TRA_TT[x.traPhep.tt]}</div>` : ''}</div></td>`}
      <td data-ten="" class="thao-tac"><div class="nhom">${nut(x).map(([viec, ten, lop]) => `<button class="${lop || ''}" data-viec="${viec}" data-id="${esc(x.id)}">${ten}</button>`).join('')}</div></td></tr>`).join('')}</tbody></table></div>`;
  }

  const khungPhep = (q, cung, x) => {
    const cho = ['CHO_DUYET', 'HR_TRA_LAI'].includes(x.trangThai) && x.loai !== 'BU_HE', sau = q.conLai - x.soNgay, pt = Math.min(100, Math.round(q.daDung / q.tieuChuan * 100));
    return `<section class="khung"><h3>Phép năm học ${tenNam(q.nam)}</h3><div class="bon">${[['Tổng phép', q.tieuChuan], ['Đã dùng', q.daDung], ['Đang chờ', q.dangCho], ['Còn lại', q.conLai]].map(([a, b]) => `<div><b>${so(b)}</b><span>${a}</span></div>`).join('')}</div>
      <progress max="${q.tieuChuan}" value="${Math.min(q.daDung, q.tieuChuan)}" aria-label="Đã dùng ${pt}%"></progress>
      <p class="nho">Thâm niên ${q.thamNien} năm. Đã dùng ${pt}%.${cho ? ` Sau khi duyệt còn <b>${so(sau)}</b> ngày.` : ''}</p>${cho && sau < 0 ? `<p class="loi">Không đủ phép: duyệt đơn này sẽ vượt ${so(-sau)} ngày.</p>` : ''}
      ${cung.length ? `<details${cung.length > 1 ? ' open' : ''}><summary class="nho dam">Các đơn trong năm học (${cung.length})</summary>${cung.map(y => `<div class="hang ke nho"><span>${khoang(y)}${y.id === x.id ? ' <b class="nhan-tt x">đơn này</b>' : ''}</span><span>${so(y.soNgay)} ngày${['CHO_DUYET', 'HR_TRA_LAI'].includes(y.trangThai) ? ' (chờ)' : y.trangThai === 'DA_TRA_PHEP' ? ' (đã hoàn)' : ''}</span></div>`).join('')}</details>` : ''}</section>`;
  };
  const chiTiet = x => {
    const d = (a, b) => b ? `<div class="hang ke"><span class="phu nho">${a}</span><span class="phai giu-dong">${b}</span></div>` : '', t = x.traPhep;
    return `<div>${d('Mã đơn', esc(x.id))}${d('Nhân viên', `<b>${esc(x.hoTen)}</b>`)}${d('Đơn vị', esc(x.donVi))}${d('Thời gian', khoang(x))}${d('Số ngày nghỉ', `<b>${soNgayChu(x)} ngày</b>`)}${d('Loại', x.loai === 'BU_HE' ? 'Nghỉ bù hè, không trừ phép' : 'Phép năm')}${d('Lý do', esc(x.lyDo))}${d('Trạng thái', npTT(x, true))}
      ${d('Ý kiến trưởng đơn vị', esc(x.ghiChuDuyet))}${d('Ý kiến nhân sự', esc(x.ghiChuHR))}${/^https?:\/\//i.test(x.dinhKem) ? d('Đính kèm', `<a href="${esc(x.dinhKem)}" target="_blank" rel="noopener noreferrer">Xem file</a>`) : ''}</div>
      ${t ? `<section class="khung"><h3>Yêu cầu trả phép</h3><p>${TRA_KIEU[t.kieu]}: <b>${so(t.soNgay)} ngày</b>${t.buoi ? ' (' + BUOI[t.buoi] + ')' : ''}. ${TRA_TT[t.tt]}.</p><p class="giu-dong">Lý do: ${esc(t.lyDo)}</p>${t.ghiChu ? `<p class="giu-dong">Ghi chú nhân sự: ${esc(t.ghiChu)}</p>` : ''}</section>` : ''}
      <section><h3>Tiến trình xử lý</h3><ol class="tien-trinh">${x.lichSu.map(l => `<li><div class="phu nho">${l.luc.slice(11, 16)}, ${ngay(l.luc)}</div><b>${esc(NP_BUOC[l.tt] || l.tt)}</b><div class="nho">${esc(l.ten)}</div>${l.gc ? `<div class="phu nho giu-dong">${esc(l.gc)}</div>` : ''}</li>`).join('')}</ol></section>`;
  };

  // Mỗi việc trên một đơn: tiêu đề, ô ghi chú, bắt buộc không, nút, việc ngược lại
  const VIEC = {
    duyet: ['Duyệt đơn nghỉ', 'Ý kiến (không bắt buộc)', false, 'Đồng ý', 'tuchoi', 'npDuyet', true, 'Đã đồng ý đơn'],
    tuchoi: ['Không đồng ý đơn nghỉ', 'Lý do không đồng ý', true, 'Không đồng ý', 'duyet', 'npDuyet', false, 'Đã từ chối đơn'],
    xacnhan: ['Xác nhận đơn nghỉ', 'Ghi chú nhân sự (không bắt buộc)', false, 'Xác nhận', 'tralai', 'npXacNhan', true, 'Đã xác nhận đơn'],
    tralai: ['Trả lại đơn nghỉ', 'Lý do trả lại', true, 'Trả lại', 'xacnhan', 'npXacNhan', false, 'Đã trả lại đơn'],
    duyettra: ['Xử lý yêu cầu trả phép', 'Ghi chú nhân sự (không bắt buộc)', false, 'Đồng ý hoàn phép', 'tuchoitra', 'npXuLyTra', true, 'Đã hoàn lại phép'],
    tuchoitra: ['Từ chối trả phép', 'Lý do từ chối', true, 'Từ chối', 'duyettra', 'npXuLyTra', false, 'Đã từ chối trả phép']
  };
  function moDon(x, viec, phep) {
    const v = VIEC[viec], than = (phep && phep.quy ? khungPhep(phep.quy, phep.cung || [], x) : '') + chiTiet(x);
    if (!v) moHop(`<h2>Chi tiết đơn nghỉ</h2>${than}`);
    else {
      const doi = v[4] === 'tralai' && x.trangThai !== 'DA_DUYET' ? null : v[4];
      moHop(`<h2>${v[0]}</h2>${viec === 'duyet' && x.trung ? `<div class="khung cung ${x.trung.lop}"><div>${x.trung.chu}</div></div>` : ''}${than}<div class="o"><label for="f-ghiChu">${v[1]}</label><textarea id="f-ghiChu" name="ghiChu"${v[2] ? ' required' : ''}></textarea></div>${doi ? `<button type="button" class="chu" data-doi>Chuyển sang: ${VIEC[doi][3]}</button>` : ''}`,
        async f => { await goi(v[5], { id: x.id, dongY: v[6], ghiChu: f.ghiChu }); bao(v[7]); veTrang(true); }, v[3], v[6] ? '' : 'nguy');
      if (doi) $('[data-doi]', hop).onclick = () => moDon(x, doi, phep);
    }
    hop.classList.add('to'); hop.scrollTop = 0;
  }
  const ganBang = (ds, lam1) => app.querySelectorAll('[data-viec]').forEach(b => { b.onclick = () => lam1(ds.find(x => x.id === b.dataset.id), b.dataset.viec); });

  /** Tính trước số ngày như app cũ; máy chủ vẫn kiểm tra lại khi gửi */
  function tinhDon(d, f) {
    const { tu, den, buoi, bu } = f, sai = chu => ({ sai: chu });
    if (!tu || !den) return null;
    if (tu > den) return sai('Ngày bắt đầu sau ngày kết thúc');
    const nam = namCua(tu);
    if (namCua(den) !== nam) return sai(`Đơn không được vượt qua ngày 30/06/${nam + 1}. Vui lòng tách thành 2 đơn.`);
    const he = d.ngayNghi.find(x => x.loai === 'HE' && tu <= x.den && den >= x.tu);
    if (bu) {
      if (tu.slice(0, 7) !== `${nam + 1}-06` || den.slice(0, 7) !== `${nam + 1}-06`) return sai(`Nghỉ bù hè chỉ đăng ký trong tháng 6/${nam + 1}`);
      if (he) return sai('Ngày nghỉ bù phải nằm ngoài thời gian nghỉ hè');
    } else if (d.laGV && he) return { sai: 'Không thể tạo đơn: đây là kỳ nghỉ hè', he };
    const le = i => d.ngayNghi.some(x => x.loai === 'LE' && x.tu <= i && i <= x.den);
    let n = 0;
    for (let t = new Date(tu + 'T00:00:00Z'); t.toISOString().slice(0, 10) <= den && n < 400; t.setUTCDate(t.getUTCDate() + 1)) if (t.getUTCDay() % 6 && !le(t.toISOString().slice(0, 10))) n++;
    if (!n) return sai(buoi && le(tu) ? 'Ngày này là ngày lễ, không cần tạo đơn' : 'Không có ngày làm việc (cuối tuần, ngày lễ không tính)');
    if (buoi) n = .5;
    const duoi = buoi ? ` (${BUOI[buoi]})` : '';
    if (bu) return { nam, chu: `${so(n)} ngày nghỉ bù hè${duoi}, không trừ phép năm` };
    if (nam !== d.quy.nam) return { nam, chu: `${so(n)} ngày${duoi}. Phép năm học ${tenNam(nam)} sẽ được kiểm tra khi gửi.` };
    const con = d.quy.conLai - d.quy.dangCho;
    return n > con ? sai(`${so(n)} ngày, vượt quá phép còn lại (${so(con)} ngày)`) : { nam, chu: `${so(n)} ngày${duoi}. Còn lại ${so(con - n)} ngày sau khi nghỉ.` };
  }
  function taoDon(d) {
    const q = d.quy, con = q.conLai - q.dangCho;
    if (con <= 0 && !d.laGV) return moHop(`<h2>Bạn đã hết ngày phép năm học ${tenNam(q.nam)}</h2><p>Tổng phép ${so(q.tieuChuan)} ngày, đã dùng ${so(q.daDung)} ngày${q.dangCho ? `, đang chờ duyệt ${so(q.dangCho)} ngày` : ''}.</p><p class="phu">Năm học mới bắt đầu từ 01/07. Có thắc mắc về số ngày phép, vui lòng liên hệ HR.</p>`);
    moHop(`<h2>Tạo đơn xin nghỉ phép</h2><div class="the vang" id="bao-he" hidden></div>
      ${d.laGV ? `<div class="o"><span class="nhan">Loại đơn</span>${nutChon('loai', [['PHEP', 'Phép năm'], ['BU_HE', 'Nghỉ bù hè']], 'PHEP')}<span class="phu nho" id="gy-loai"></span></div>` : ''}
      <div class="doi">${o('tuNgay', 'Từ ngày', '', `type="date" required min="${d.homNay}"`)}${o('denNgay', 'Đến ngày', '', `type="date" required min="${d.homNay}"`)}</div>
      <div class="o"><span class="nhan">Loại nghỉ</span>${nutChon('buoi', [['', 'Cả ngày'], ['SANG', 'Buổi sáng'], ['CHIEU', 'Buổi chiều']], '')}<span class="phu nho" id="gy-buoi"></span></div>
      <div class="o"><span class="nhan">Số ngày làm việc</span><output id="so-ngay" class="ket-qua"></output><span class="phu nho" id="gy-nam"></span></div>
      <div class="o"><label for="f-lyDo">Lý do nghỉ</label><textarea id="f-lyDo" name="lyDo" required placeholder="Nhập lý do xin nghỉ phép"></textarea></div>
      ${o('dinhKem', 'File đính kèm (tùy chọn)', '', 'type="url" placeholder="Dán link file Google Drive (nếu có)"')}`,
      async f => { const r = await goi('npTao', f); bao(`Đã gửi đơn ${so(r.soNgay)} ngày, ${r.tuDuyet ? 'chờ HR xác nhận' : 'chờ trưởng đơn vị duyệt'}`); veTrang(true); }, 'Gửi đơn');
    hop.classList.add('to');
    const a = $('#f-tuNgay'), b = $('#f-denNgay'), kq = $('#so-ngay'), nut = $('button.chinh', hop);
    const xem = () => {
      const buoi = giaTri('buoi'), bu = giaTri('loai') === 'BU_HE';
      b.readOnly = !!buoi; if (buoi && a.value) b.value = a.value;
      $('#gy-buoi').textContent = buoi ? `Nghỉ ${BUOI[buoi]} = 0,5 ngày phép, chỉ áp dụng cho một ngày.` : 'Chọn buổi sáng hoặc buổi chiều nếu chỉ nghỉ nửa ngày.';
      if (d.laGV) $('#gy-loai').textContent = bu ? `Dành cho giảng viên làm nhiệm vụ trong kỳ nghỉ hè. Đăng ký trong tháng 6, ngoài thời gian nghỉ hè, không trừ phép năm.` : 'Trừ vào số ngày phép của năm học.';
      const r = tinhDon(d, { tu: a.value, den: b.value, buoi, bu });
      kq.textContent = r ? r.sai || r.chu : 'Tự động tính sau khi chọn ngày'; kq.className = 'ket-qua' + (r ? r.sai ? ' xau' : ' tot' : '');
      $('#gy-nam').textContent = r && r.nam !== undefined ? `Thuộc năm học ${tenNam(r.nam)} (01/07/${r.nam} đến 30/06/${r.nam + 1})` : '';
      $('#bao-he').hidden = !(r && r.he);
      if (r && r.he) $('#bao-he').textContent = `Khoảng thời gian này nằm trong kỳ nghỉ hè (${ngay(r.he.tu)} đến ${ngay(r.he.den)}). Giảng viên không cần tạo đơn. Nếu được phân công làm việc trong kỳ nghỉ hè, chọn "Nghỉ bù hè" để đăng ký ngày nghỉ khác trong tháng 6.`;
      nut.disabled = !!(r && r.sai);
    };
    a.addEventListener('change', () => { if (a.value) { b.min = a.value; if (!b.value || b.value < a.value) b.value = a.value; } });
    $('form', hop).addEventListener('change', xem); xem();
  }
  function traPhep(x) {
    const kieu = [['TOAN_BO', 'Trả toàn bộ', 'Hủy toàn bộ đơn, hoàn đủ ngày phép']];
    if (x.soNgay > .5) kieu.push(['MOT_PHAN', 'Trả một phần', 'Trả lại một số ngày, vẫn nghỉ phần còn lại']);
    if (x.soNgay >= 1) kieu.push(['NUA_NGAY', 'Trả nửa ngày', 'Trả lại buổi sáng hoặc buổi chiều (0,5 ngày)']);
    moHop(`<h2>Trả phép</h2><section class="khung"><p><b>${khoang(x)}</b>, đã đăng ký ${soNgayChu(x)} ngày</p><p class="nho giu-dong">Lý do nghỉ: ${esc(x.lyDo)}</p></section>
      <div class="o"><span class="nhan">Loại trả phép</span>${nutChon('kieu', kieu, 'TOAN_BO', true)}</div>
      <div id="o-so">${chon('soNgay', 'Số ngày muốn trả', Array.from({ length: Math.max(0, x.soNgay * 2 - 1) }, (_, i) => [(i + 1) / 2, so((i + 1) / 2) + ' ngày']))}</div>
      <div class="o" id="o-tb"><span class="nhan">Chọn buổi trả</span>${nutChon('buoi', [['SANG', 'Buổi sáng'], ['CHIEU', 'Buổi chiều']], '')}</div>
      <div class="o"><label for="f-lyDo">Lý do trả phép</label><textarea id="f-lyDo" name="lyDo" required placeholder="Ví dụ: Đã sắp xếp được công việc, không cần nghỉ nữa"></textarea></div><p class="ket-qua tot" id="xem-tra"></p>`,
      async f => { const r = await goi('npTra', { id: x.id, ...f }); bao(r.xong ? 'Đã hoàn lại phép' : 'Đã gửi yêu cầu trả phép, chờ HR xác nhận'); veTrang(true); }, 'Gửi yêu cầu');
    hop.classList.add('to');
    const xem = () => {
      const k = giaTri('kieu'), b = giaTri('buoi'), n = k === 'TOAN_BO' ? x.soNgay : k === 'NUA_NGAY' ? .5 : Number($('#f-soNgay').value);
      $('#o-so').hidden = k !== 'MOT_PHAN'; $('#o-tb').hidden = k !== 'NUA_NGAY';
      $('#xem-tra').textContent = k === 'TOAN_BO' ? `Hoàn lại ${so(n)} ngày, đơn nghỉ được hủy sau khi HR xác nhận.` : `Trả ${so(n)} ngày${k === 'NUA_NGAY' ? ` (${b ? BUOI[b] : 'chưa chọn buổi'})` : ''}, còn nghỉ ${so(x.soNgay - n)} ngày sau khi HR xác nhận.`;
    };
    $('form', hop).addEventListener('change', xem); xem();
  }

  async function nghiPhep(ve, nam) {
    const d = await goi('npTrang', nam ? { nam: Number(nam) } : {}), q = d.quy, con = q.conLai - q.dangCho, pt = Math.min(100, Math.round(q.daDung / q.tieuChuan * 100));
    const nghi = d.ngayNghi.filter(x => x.nam === q.nam), he = nghi.filter(x => x.loai === 'HE');
    const nut = x => [['xem', 'Xem'], ...(['CHO_DUYET', 'HR_TRA_LAI'].includes(x.trangThai) ? [['huy', 'Hủy đơn', 'nguy']] : []), ...(['DA_DUYET', 'DA_XAC_NHAN'].includes(x.trangThai) && x.tu > d.homNay && !traCho(x) ? [['tra', 'Trả phép']] : [])];
    ve(trangCon('#/', 'Đơn nghỉ của tôi', d.nguoiDuyet ? d.nguoiDuyet.length ? 'Người duyệt: ' + esc(d.nguoiDuyet.join(', ')) : 'Đơn của bạn được tự duyệt, sau đó HR xác nhận' : 'Đơn vị của bạn chưa có trưởng đơn vị. Vui lòng liên hệ HR.', `${bangThu(d)}
      <div class="tren"><select id="nam" class="chon-thang" aria-label="Năm học">${tuyChon([d.namNay - 1, d.namNay, d.namNay + 1].map(y => [y, 'Năm học ' + tenNam(y)]), q.nam)}</select><button class="chinh" id="tao">${con > 0 || d.laGV ? 'Tạo đơn nghỉ' : 'Hết ngày phép'}</button></div>
      <div class="so-lon">${oSo(`Ngày phép, ${q.thamNien} năm thâm niên`, so(q.tieuChuan))}${oSo('Đã sử dụng', so(q.daDung))}${oSo('Đang chờ duyệt', so(q.dangCho))}${oSo('Còn lại', so(q.conLai), 'xanh')}</div>
      <div><progress max="${q.tieuChuan}" value="${Math.min(q.daDung, q.tieuChuan)}" aria-label="Đã dùng ${pt}%"></progress><p class="phu nho">Đã dùng ${pt}% phép năm học ${tenNam(q.nam)} (01/07/${q.nam} đến 30/06/${q.nam + 1})${q.buHe ? `. Nghỉ bù hè ${so(q.buHe)} ngày, không trừ phép` : ''}</p></div>
      ${d.laGV && he.length ? `<div class="the"><p><b>Nghỉ hè giảng viên:</b> ${he.map(khoang).join('; ')}. Trong thời gian này không cần tạo đơn.</p></div>` : ''}
      <div class="loc"><select id="l-tt" aria-label="Lọc trạng thái">${tuyChon(locTT, '')}</select><input type="date" id="l-tu" aria-label="Từ ngày"><input type="date" id="l-den" aria-label="Đến ngày"></div><div id="bang"></div>
      ${nghi.length ? `<details class="the"><summary class="dam">Ngày lễ và kỳ nghỉ hè năm học ${tenNam(q.nam)}</summary><div>${nghi.map(x => `<div class="hang ke"><span>${esc(x.ghiChu)}</span><span class="phu nho phai">${khoang(x)}</span></div>`).join('')}</div></details>` : ''}`));
    app.classList.add('rong-trang');
    const veBang = () => {
      const ds = d.don.filter(x => khopTT(x, $('#l-tt').value) && khopNgay(x, $('#l-tu').value, $('#l-den').value));
      $('#bang').innerHTML = bangDon(ds, false, nut, d.don.length ? 'Không có đơn nào khớp bộ lọc.' : 'Chưa có đơn nghỉ phép nào trong năm học này.');
      ganBang(ds, (x, v) => v === 'tra' ? traPhep(x) : v === 'huy' ? moHop(`<h2>Hủy đơn này?</h2><p>${khoang(x)}, ${soNgayChu(x)} ngày.</p>`, async () => { await goi('npHuy', { id: x.id }); bao('Đã hủy đơn'); veTrang(true); }, 'Hủy đơn', 'nguy') : moDon(x));
    };
    ['l-tt', 'l-tu', 'l-den'].forEach(i => { $('#' + i).onchange = veBang; }); veBang();
    $('#nam').onchange = e => { location.hash = '#/nghiphep/' + e.target.value; };
    $('#tao').onclick = () => taoDon(d);
  }

  // ---------- Lịch nghỉ của đơn vị, cho người duyệt nhìn tổng thể ----------
  const congNgay = (iso, n) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const thu = iso => new Date(iso + 'T00:00:00Z').getUTCDay(), TEN_THU = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const ngayGon = iso => iso.slice(8) + '/' + iso.slice(5, 7);
  const ngayNghiChung = (l, iso) => !(thu(iso) % 6) || l.le.some(x => x.tu <= iso && iso <= x.den);
  const nguong = g => Math.max(2, Math.ceil(g.nguoi.length / 3));          // từ 1/3 đơn vị nghỉ cùng ngày thì báo đỏ
  /** Ai nghỉ ngày này: đã duyệt và đang chờ; bo = mã đơn không tính */
  const aiNghi = (g, iso, bo) => {
    const kq = { duyet: [], cho: [] };
    g.nguoi.forEach(n => {
      const ds = n.don.filter(x => x.id !== bo && x.tu <= iso && iso <= x.den);
      if (!ds.length) return;
      const c = ds.every(x => x.cho), b = ds.length === 1 && ds[0].buoi ? ` (${ds[0].buoi === 'SANG' ? 'sáng' : 'chiều'})` : '';
      kq[c ? 'cho' : 'duyet'].push({ ma: n.ma, ten: n.ten + b });
    });
    return kq;
  };
  /** Ngày đông nhất trong thời gian của đơn, để người duyệt cân nhắc */
  function xemTrung(l, x) {
    const g = l.nhom.find(k => k.nguoi.some(n => n.ma === x.ma));
    if (!g) return null;
    let nhat = null;
    for (let i = x.tu, n = 0; i <= x.den && n < 400; i = congNgay(i, 1), n++) {
      if (ngayNghiChung(l, i)) continue;
      const a = aiNghi(g, i, x.id); a.duyet = a.duyet.filter(y => y.ma !== x.ma); a.cho = a.cho.filter(y => y.ma !== x.ma); a.ngay = i;
      if (!nhat || a.duyet.length > nhat.duyet.length || a.duyet.length === nhat.duyet.length && a.cho.length > nhat.cho.length) nhat = a;
    }
    if (!nhat) return null;
    const so = nhat.duyet.length, ten = ds => ds.map(y => esc(y.ten)).join(', '), sau = `Nếu đồng ý: ${so + 1}/${g.nguoi.length} người nghỉ`;
    const cho = nhat.cho.length ? `<div>Đang chờ duyệt: ${ten(nhat.cho)}</div>` : '';
    return { lop: so && so + 1 >= nguong(g) ? 'xau' : 'tot', chu: so ? `<b>Ngày ${ngayGon(nhat.ngay)} đã có ${so} người nghỉ</b><div>${ten(nhat.duyet)}</div>${cho}<div>${sau}</div>` : `<b>${nhat.cho.length ? 'Chưa có ai được duyệt nghỉ' : 'Không trùng ai'}</b>${cho}<div>${sau}</div>` };
  }
  /** Ba ô tóm tắt trên lịch; cách đếm giống dòng "Số người nghỉ" của lịch, tính cả đơn đang chờ */
  function oTomTat(l, g, cho, nhieu) {
    const dem = i => { const a = ngayNghiChung(l, i) ? { duyet: [], cho: [] } : aiNghi(g, i); return { i, n: a.duyet.length + a.cho.length, c: a.cho.length }; };
    const nay = dem(l.homNay), nhat = [...Array(21)].map((_, k) => dem(congNgay(l.homNay, k))).reduce((a, b) => b.n > a.n ? b : a);
    const gom = x => x.c ? `gồm ${x.c} đơn chờ duyệt` : '', o = (nhan, gt, phu, lop) => `<div class="the ${lop || ''}"><span class="${lop ? '' : 'phu'}">${nhan}</span><b>${gt}</b>${phu ? `<span class="phu nho">${phu}</span>` : ''}</div>`;
    const n = cho.filter(x => g.nguoi.some(y => y.ma === x.ma)).length;
    return `${nhieu ? `<h2>${esc(g.ten)}</h2>` : ''}<div class="so-lon ba">${o('Hôm nay nghỉ', `${nay.n}/${g.nguoi.length}`, gom(nay))}${o('Đông nhất 3 tuần tới', `${nhat.n}/${g.nguoi.length}`, nhat.n ? ['ngày ' + ngayGon(nhat.i), gom(nhat)].filter(Boolean).join(', ') : '')}${o('Đơn chờ duyệt', n, '', n ? 'vang' : '')}</div>`;
  }
  function veLich(l, g, dau, moRong) {
    const ng = [...Array(19)].map((_, i) => congNgay(dau, i)), cuoi = ng[18], tong = g.nguoi.length, nay = l.homNay;
    const lam = ng.filter(i => !ngayNghiChung(l, i)), dem = Object.fromEntries(lam.map(i => [i, aiNghi(g, i)])), sl = i => dem[i] ? dem[i].duyet.length + dem[i].cho.length : 0, dong = i => sl(i) >= nguong(g);
    const co = g.nguoi.map(n => ({ n, ds: n.don.filter(x => x.tu <= cuoi && x.den >= dau && lam.some(i => x.tu <= i && i <= x.den)).sort((a, b) => a.tu < b.tu ? -1 : 1) })).filter(x => x.ds.length).sort((a, b) => a.ds[0].tu < b.ds[0].tu ? -1 : a.ds[0].tu > b.ds[0].tu ? 1 : 0);
    const cot = i => `${ngayNghiChung(l, i) ? 'nghi' : ''}`;
    const o = (ds, i) => ngayNghiChung(l, i) ? '' : ds.filter(x => x.tu <= i && i <= x.den).map(x => `<span class="ko ${x.cho ? 'treo' : ''} ${x.tu === i || i === dau ? 'dau-ko' : ''} ${x.den === i || i === cuoi ? 'het-ko' : ''} ${x.buoi === 'SANG' ? 'sang' : x.buoi === 'CHIEU' ? 'chieu' : ''}" title="${x.cho ? 'Chờ duyệt' : 'Đã duyệt'}${x.buoi ? ', ' + BUOI[x.buoi] : ''}"></span>`).join('');
    const coNghi = lam.filter(sl), hien = moRong ? coNghi : coNghi.slice(0, 7);
    return `<div class="tren"><div><h2>Lịch nghỉ của ${esc(g.ten)}</h2><p class="phu">${ngay(dau)} đến ${ngay(cuoi)}. ${tong} người</p></div><div class="nhom"><button data-lich="-21"${dau <= congNgay(nay, -49) ? ' disabled' : ''}>Trước</button><button data-lich="0">Hôm nay</button><button data-lich="21">Sau</button></div></div>
      ${co.length ? `<div class="lich-cuon"><table class="lich-bang"><thead><tr><th>Nhân viên</th>${ng.map(i => `<th class="${i === nay ? 'nay' : cot(i)}">${Number(i.slice(8))}<small>${i === nay ? 'Nay' : TEN_THU[thu(i)]}</small></th>`).join('')}</tr></thead>
        <tbody>${co.map(({ n, ds }) => `<tr><th scope="row">${esc(n.ten)}</th>${ng.map(i => `<td class="${cot(i)}">${o(ds, i)}</td>`).join('')}</tr>`).join('')}</tbody>
        <tfoot><tr><th scope="row">Số người nghỉ</th>${ng.map(i => `<td class="${cot(i)} ${dong(i) ? 'dong' : ''}">${sl(i) ? sl(i) + '/' + tong : ''}</td>`).join('')}</tr></tfoot></table></div>
      <div class="chu-thich"><span><i class="ko"></i>Đã duyệt</span><span><i class="ko treo"></i>Chờ duyệt</span><span><i class="do-n"></i>Từ ${nguong(g)} người nghỉ trở lên</span><span>Số người nghỉ tính cả đơn đang chờ</span></div>
      <div class="lich-ds">${hien.map(i => `<div class="hang ke"><div><b>${TEN_THU[thu(i)]} ${ngayGon(i)}</b><div class="phu nho">${[...dem[i].duyet.map(y => esc(y.ten)), ...dem[i].cho.map(y => esc(y.ten) + ', <span class="nhan-tt v nho">chờ duyệt</span>')].join('; ')}</div></div><span class="nhan-tt ${dong(i) ? 'd' : 'p'}">${sl(i)}/${tong} người</span></div>`).join('')}${coNghi.length > hien.length ? `<button class="rong" data-them>Xem thêm ${coNghi.length - hien.length} ngày</button>` : ''}</div>` : '<p class="phu">Không có ai nghỉ trong thời gian này.</p>'}`;
  }
  function ganLich(l) {
    const dauTuan = congNgay(l.homNay, -((thu(l.homNay) + 6) % 7));
    app.querySelectorAll('.lich').forEach((s, i) => {
      let dau = dauTuan, mo = false;
      const ve1 = () => {
        s.innerHTML = veLich(l, l.nhom[i], dau, mo);
        s.querySelectorAll('[data-lich]').forEach(b => { b.onclick = () => { const n = Number(b.dataset.lich); dau = n ? congNgay(dau, n) : dauTuan; mo = false; ve1(); }; });
        const t = $('[data-them]', s); if (t) t.onclick = () => { mo = true; ve1(); };
      };
      ve1();
    });
  }

  async function duyetNghi(ve) {
    const d = await goi('npDsDuyet'), tat = [...d.cho, ...d.xong], dv = [...new Set(tat.map(x => x.donVi))];
    if (d.lich) d.cho.forEach(x => { x.trung = xemTrung(d.lich, x); });
    ve(trangCon('#/', 'Phê duyệt đơn nghỉ', `${d.cho.length} đơn chờ duyệt`, `${bangThu(d)}${d.lich ? d.lich.nhom.map((g, i, a) => oTomTat(d.lich, g, d.cho, a.length > 1) + '<section class="the lich"></section>').join('') : ''}<div class="loc"><select id="l-tt" aria-label="Lọc trạng thái">${tuyChon([['CHO', 'Chờ duyệt'], ['', 'Tất cả'], ['DUYET', 'Đã duyệt'], ['TU_CHOI', 'Không đồng ý']], 'CHO')}</select>${dv.length > 1 ? `<select id="l-dv" aria-label="Lọc đơn vị">${tuyChon([['', 'Tất cả đơn vị'], ...dv], '')}</select>` : ''}</div><div id="bang"></div>`));
    app.classList.add('rong-trang');
    const veBang = () => {
      const t = $('#l-tt').value, u = $('#l-dv') ? $('#l-dv').value : '';
      const ds = tat.filter(x => (!u || x.donVi === u) && (!t || (t === 'CHO' ? x.trangThai === 'CHO_DUYET' : t === 'TU_CHOI' ? x.trangThai === 'TU_CHOI' : !['CHO_DUYET', 'TU_CHOI', 'DA_HUY'].includes(x.trangThai))));
      $('#bang').innerHTML = bangDon(ds, true, x => x.trangThai === 'CHO_DUYET' ? [['duyet', 'Đồng ý', 'chinh'], ['tuchoi', 'Không đồng ý', 'nguy'], ['xem', 'Xem']] : [['xem', 'Xem']], t === 'CHO' ? 'Không có đơn nào chờ phê duyệt.' : 'Không có đơn nào.', t === 'CHO' && !!d.lich);
      ganBang(ds, (x, v) => moDon(x, v, x));
    };
    app.querySelectorAll('.loc select').forEach(x => { x.onchange = veBang; }); veBang(); if (d.lich) ganLich(d.lich);
  }

  const chonNamHoc = d => `<div class="o"><label for="namhoc">Năm học</label><select id="namhoc" class="chon-thang">${tuyChon([d.namNay - 1, d.namNay, d.namNay + 1].map(y => [y, tenNam(y)]), d.nam)}</select></div>`;
  const ganNamHoc = () => { $('#namhoc').onchange = e => { kho.ghi('namHoc', Number(e.target.value)); veTrang(true); }; };

  async function hrNghiPhep(ve) {
    const d = await goi('npHR', { nam: kho.lay('namHoc') ?? '' }), dem = f => d.don.filter(f).length, loc = kho.lay('locNP') || {};
    const nut = x => {
      if (x.ma === d.toi) return [['xem', 'Xem']];
      return [...(traCho(x) ? [['duyettra', 'Duyệt trả phép', 'chinh']] : []), ...(['DA_DUYET', 'HR_TRA_LAI'].includes(x.trangThai) ? [['xacnhan', 'Xác nhận', 'chinh']] : []), ...(x.trangThai === 'CHO_DUYET' ? [['duyet', 'Duyệt thay']] : []), ['xem', 'Xem']];
    };
    ve(trangHR('hr/nghiphep', `<div class="tren"><div><h1>Quản lý nghỉ phép</h1><p class="phu">${d.donVi ? esc(d.donVi) + '. ' : ''}Năm học ${tenNam(d.nam)}, từ 01/07 đến 30/06</p></div>${chonNamHoc(d)}</div>${bangThu(d)}
      <div class="so-lon">${oSo('Chờ trưởng đơn vị duyệt', dem(x => x.trangThai === 'CHO_DUYET'))}${oSo('Chờ nhân sự xác nhận', dem(x => x.trangThai === 'DA_DUYET'), 'vang')}${oSo('Nhân sự đã xác nhận', dem(x => x.trangThai === 'DA_XAC_NHAN'))}${oSo('Chờ duyệt trả phép', dem(traCho), 'vang')}${oSo('Không đồng ý', dem(x => x.trangThai === 'TU_CHOI'))}</div>
      <div class="nhom" role="tablist"><button id="t-don" role="tab">Tất cả đơn</button><button id="t-nguoi" role="tab">Phép từng người</button><button id="xuat">Tải file Excel</button></div>
      <div class="loc bon-cot" id="loc-don"><input id="l-q" placeholder="Tìm tên, mã đơn hoặc đơn vị" aria-label="Tìm" value="${esc(loc.q || '')}"><select id="l-tt" aria-label="Lọc trạng thái">${tuyChon(locTT, loc.tt || '')}</select><input type="date" id="l-tu" aria-label="Từ ngày"><input type="date" id="l-den" aria-label="Đến ngày"></div>
      <input id="n-q" placeholder="Tìm theo tên hoặc đơn vị" aria-label="Tìm nhân viên"><div id="bang"></div>`));
    let tab = loc.tab || 'don';
    const veBang = () => {
      kho.ghi('locNP', { tab, q: $('#l-q').value, tt: $('#l-tt').value });
      ['don', 'nguoi'].forEach(t => { $('#t-' + t).className = tab === t ? 'toi' : ''; $('#t-' + t).setAttribute('aria-selected', tab === t); });
      $('#loc-don').hidden = tab !== 'don'; $('#n-q').hidden = tab === 'don';
      if (tab === 'don') {
        const q = khongDau($('#l-q').value.trim());
        const ds = d.don.filter(x => khopTT(x, $('#l-tt').value) && khopNgay(x, $('#l-tu').value, $('#l-den').value) && (!q || khongDau([x.hoTen, x.donVi, x.id].join(' ')).includes(q)));
        $('#bang').innerHTML = bangDon(ds, true, nut, 'Không có đơn nào.');
        return ganBang(ds, (x, v) => moDon(x, v, phep(x)));
      }
      const q = khongDau($('#n-q').value.trim());
      $('#bang').innerHTML = `<div class="cuon"><table><thead><tr><th>Họ tên</th><th class="phai">Thâm niên</th><th class="phai">Được nghỉ</th><th class="phai">Đã dùng</th><th class="phai">Đang chờ</th><th class="phai">Còn lại</th></tr></thead><tbody>${d.quy.filter(n => !q || khongDau(n.hoTen + ' ' + n.donVi).includes(q)).map(n => `<tr><th scope="row">${esc(n.hoTen)}<div class="phu nho">${esc(n.donVi)}${n.vao ? '' : ', <span class="nhan-tt v">chưa có ngày vào làm</span>'}</div></th>${['thamNien', 'tieuChuan', 'daDung', 'dangCho', 'conLai'].map(k => `<td class="phai so${k === 'conLai' ? ' dam' : ''}">${so(n[k])}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="6">Không tìm thấy ai.</td></tr>'}</tbody></table></div>`;
    };
    const phep = x => { const quy = d.quy.find(n => n.ma === x.ma); return quy && { quy, cung: d.don.filter(y => y.ma === x.ma && !['TU_CHOI', 'DA_HUY'].includes(y.trangThai)) }; };
    $('#t-don').onclick = () => { tab = 'don'; veBang(); }; $('#t-nguoi').onclick = () => { tab = 'nguoi'; veBang(); };
    ['l-q', 'n-q'].forEach(i => { $('#' + i).oninput = veBang; }); ['l-tt', 'l-tu', 'l-den'].forEach(i => { $('#' + i).onchange = veBang; });
    ganNamHoc(); veBang();
    $('#xuat').onclick = e => lam(e.currentTarget, () => xuatNghiPhep(d, tenNam(d.nam), x => (NP_TT[x.trangThai] || [''])[0]));
  }

  async function hrNgayNghi(ve) {
    const d = await goi('dsNgayNghi', { nam: kho.lay('namHoc') ?? '' }), LOAI = { LE: 'Ngày lễ, Tết', HE: 'Nghỉ hè giảng viên' };
    ve(trangHR('hr/ngaynghi', `<div class="tren"><div><h1>Ngày lễ, nghỉ hè</h1><p class="phu">Năm học ${tenNam(d.nam)}. Ngày lễ không tính vào phép. Trong kỳ nghỉ hè, giảng viên không tạo đơn phép.</p></div>${chonNamHoc(d)}</div>${d.suaDuoc ? '<div><button class="chinh" id="them">Thêm</button></div>' : '<p class="phu">Lịch này dùng chung cho mọi đơn vị, do HR tổng cập nhật.</p>'}
      <div class="cuon"><table><thead><tr><th>Tên</th><th>Loại</th><th>Thời gian</th><th><span class="phu">Thao tác</span></th></tr></thead><tbody>${d.ds.map((x, i) => `<tr><th scope="row">${esc(x.ghiChu)}</th><td>${LOAI[x.loai]}</td><td class="so">${khoang(x)}</td><td>${d.suaDuoc ? `<button data-sua="${i}">Sửa</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4">Chưa có ngày nghỉ nào cho năm học này.</td></tr>'}</tbody></table></div>`));
    ganNamHoc();
    const mo = x => {
      moHop(`<h2>${x ? 'Sửa' : 'Thêm'} ngày nghỉ</h2>${o('ghiChu', 'Tên', x && x.ghiChu, 'required')}${chon('loai', 'Loại', Object.entries(LOAI), x && x.loai)}<div class="doi">${o('tu', 'Từ ngày', x && x.tu, 'type="date" required')}${o('den', 'Đến ngày', x && x.den, 'type="date" required')}</div>
        <p class="phu nho">Các đơn đã tạo trước đó không tự tính lại số ngày.</p>${x ? '<button type="button" class="nguy" data-xoa>Xóa ngày nghỉ này</button>' : ''}`,
        async f => { await goi('luuNgayNghi', { ...f, ...(x ? { dong: x.dong, tuCu: x.tu, denCu: x.den } : {}) }); bao('Đã lưu'); veTrang(true); });
      if (x) $('[data-xoa]', hop).onclick = () => moHop(`<h2>Xóa "${esc(x.ghiChu)}"?</h2><p>${khoang(x)}</p>`, async () => { await goi('xoaNgayNghi', { dong: x.dong, tuCu: x.tu, denCu: x.den }); bao('Đã xóa'); veTrang(true); }, 'Xóa', 'nguy');
    };
    if ($('#them')) $('#them').onclick = () => mo(null);
    app.querySelectorAll('[data-sua]').forEach(b => { b.onclick = () => mo(d.ds[b.dataset.sua]); });
  }

  // ---------- HR ----------
  // Mặc định là kỳ gần nhất đã tới ngày mở thường lệ (ngày 25)
  const thangHR = () => { const m = new Date(Date.now() + 7 * 3600e3 - 24 * 86400e3).toISOString().slice(0, 7); return kho.lay('thangHR') || (m < '2027-01' ? '2027-01' : m); };
  const oThang = t => `<div class="o"><label for="thang">Tháng</label><input class="chon-thang" type="month" id="thang" value="${t}" min="2026-12"></div>`;
  const ganThang = () => { $('#thang').onchange = e => { if (/^\d{4}-\d\d$/.test(e.target.value)) { kho.ghi('thangHR', e.target.value); veTrang(true); } }; };

  // Đơn vị đang xem ở trang Đánh giá và Báo cáo; '' = tất cả (chỉ HR tổng)
  const pvHR = () => { const x = kho.lay('pvHR') || ''; return toi.laTong || toi.dvHR.includes(x) ? x : ''; };
  const oPhamVi = d => d.dsPhamVi.length > 1 ? `<div class="o"><label for="pv">Đơn vị</label><select id="pv">${tuyChon(d.dsPhamVi.map(x => [x, x || 'Tất cả đơn vị']), d.phamVi)}</select></div>` : '';
  const ganPhamVi = () => { if ($('#pv')) $('#pv').onchange = e => { kho.ghi('pvHR', e.target.value); veTrang(true); }; };

  async function hrKy(ve) {
    const thang = thangHR(), donVi = pvHR(), d = await goi('theoDoi', { thang, donVi }), k = d.ky, tenPV = d.phamVi || 'tất cả đơn vị';
    const c = f => d.donVi.reduce((a, x) => a + x[f], 0), chua = d.chuaNop.length;
    const tt = x => { const a = [x.viTri - x.daNop && `${x.viTri - x.daNop} chưa nộp`, x.choDuyet && `${x.choDuyet} chờ duyệt`, x.capTren && `${x.capTren} nộp cấp trên`].filter(Boolean).join(', '); return (a ? esc(a) : '<span class="nhan-tt x">Hoàn tất</span>') + (x.khoa ? '<br><span class="nhan-tt p">Đã khóa sổ</span>' : ''); };
    const dong = (x, the) => `<tr><th scope="row">${esc(x.donVi)}</th>${['viTri', 'daNop', 'daDuyet'].map(f => `<td class="phai so">${x[f]}</td>`).join('')}<td>${tt(x)}</td></tr>`;
    ve(trangHR('hr', `<div class="tren"><div><h1>Đánh giá tháng ${tenThang(thang)}</h1><p class="phu"><b>${{ KHOA: 'Đã khóa sổ', CHUA: 'Chưa mở', MO: 'Đang nhận phiếu', HET: 'Đã đóng nộp, còn duyệt' }[k.nhan]}.</b> Nộp từ ${ngay(k.moTu)} đến ${ngay(k.hanNop)}, duyệt đến ${ngay(k.hanDuyet)}</p>${d.phamVi ? `<p class="phu">${esc(d.phamVi)}</p>` : '<p class="phu">Thời gian chung. Đơn vị nào đã đặt riêng thì theo thời gian riêng.</p>'}</div>${oThang(thang)}</div>${oPhamVi(d)}
      <div class="nhom">${k.khoa && d.phamVi && k.khoaChung ? '<span class="phu">HR tổng đã khóa sổ tháng này cho tất cả đơn vị.</span>' : k.khoa ? '<button id="mo">Mở lại sổ</button>' : '<button id="han">Cài thời gian</button><button class="chinh" id="khoa">Khóa sổ tháng</button>'}<a class="nut" href="#/hr/baocao">Xuất Excel theo mẫu</a></div>
      <div class="so-lon"><div class="the"><span class="phu">Đã nộp</span><b>${c('daNop')}/${c('viTri')}</b></div><div class="the"><span class="phu">Đã duyệt</span><b>${c('daDuyet')}</b></div><div class="the"><span class="phu">Chờ duyệt</span><b>${c('choDuyet')}</b></div><div class="the vang"><span>Chưa nộp</span><b>${chua}</b></div></div>
      <div class="tren"><h2>Tiến độ theo đơn vị</h2>${chua && (k.nhan === 'MO' || !d.phamVi) ? '<button id="nhac">Gửi email nhắc nộp</button>' : ''}</div>
      <div class="cuon"><table><thead><tr><th>Đơn vị</th><th class="phai">Phiếu</th><th class="phai">Đã nộp</th><th class="phai">Đã duyệt</th><th>Tình trạng</th></tr></thead><tbody>${d.donVi.map(x => dong(x)).join('')}</tbody>
        <tfoot>${dong({ donVi: 'Tổng', viTri: c('viTri'), daNop: c('daNop'), daDuyet: c('daDuyet'), choDuyet: c('choDuyet'), capTren: c('capTren') })}</tfoot></table></div>
      ${chua ? `<details class="the"><summary class="dam">Danh sách chưa nộp (${chua})</summary><div>${d.chuaNop.map(x => `<div class="hang ke"><span>${esc(x.hoTen)}${x.coEmail ? '' : ' <span class="phu nho">(chưa có email)</span>'}</span><span class="phu nho phai">${esc(x.donVi)}, ${x.loaiPhieu}</span></div>`).join('')}</div></details>` : ''}`));
    ganThang(); ganPhamVi();
    const nut = (id, f) => { const b = $('#' + id); if (b) b.onclick = f; };
    nut('han', () => moHop(`<h2>Cài thời gian kỳ tháng ${tenThang(thang)}</h2><p>Áp dụng cho: <b>${esc(tenPV)}</b></p>${o('moTu', 'Mở nộp từ ngày', k.moTu, 'type="date" required')}${o('hanNop', 'Nộp đến hết ngày', k.hanNop, 'type="date" required')}${o('hanDuyet', 'Duyệt đến ngày', k.hanDuyet, 'type="date" required')}<p class="phu nho">Hết ngày nộp, app tự đóng nhận phiếu. Muốn cho nộp trễ thì dời ngày này. Trưởng đơn vị vẫn duyệt được cho đến khi khóa sổ.</p>`, async f => { await goi('luuKy', { thang, donVi, ...f }); bao('Đã lưu'); veTrang(true); }));
    nut('khoa', () => moHop(`<h2>Khóa sổ tháng ${tenThang(thang)}?</h2><p>Áp dụng cho: <b>${esc(tenPV)}</b>. Sau khi khóa, không ai nộp, sửa hay duyệt phiếu tháng này được nữa.${chua || c('choDuyet') ? ` <b>Hiện còn ${chua} phiếu chưa nộp và ${c('choDuyet')} phiếu chờ duyệt.</b>` : ''}</p><p class="phu">HR có thể mở lại và phải ghi lý do.</p>`, async () => { await goi('khoaKy', { thang, donVi }); bao('Đã khóa sổ'); veTrang(true); }, 'Khóa sổ'));
    nut('mo', () => moHop(`<h2>Mở lại sổ tháng ${tenThang(thang)}</h2><p>Áp dụng cho: <b>${esc(tenPV)}</b></p>${o('lyDo', 'Lý do', '', 'required maxlength="300"')}`, async f => { await goi('moKy', { thang, donVi, ...f }); bao('Đã mở lại'); veTrang(true); }, 'Mở lại'));
    nut('nhac', () => {
      const co = d.chuaNop.filter(x => x.coEmail).length;
      moHop(`<h2>Gửi email nhắc nộp?</h2><p>${co ? `Gửi tới những người chưa nộp và đã có email (${co} phiếu).` : 'Không ai trong danh sách chưa nộp có email.'}${chua - co ? ` ${chua - co} phiếu thuộc người chưa có email, cần nhắc trực tiếp.` : ''}</p>`, co ? async () => { const r = await goi('nhac', { thang, donVi }); bao(`Đã gửi ${r.daGui} email`); } : null, 'Gửi email');
    });
  }

  async function hrNhanSu(ve) {
    const d = await goi('dsNhanSu'), ten = { ...d.tenCham, ...Object.fromEntries(d.nguoi.map(n => [n.ma, n.hoTen])) };
    const loc = kho.lay('locNS') || { q: '', dv: '', loai: '' };
    ve(trangHR('hr/nhansu', `<div class="tren"><div><h1>Nhân sự</h1><p class="phu">Mỗi người một tài khoản, có thể có nhiều vị trí</p></div><button class="chinh" id="them">Thêm nhân sự</button></div>
      <div class="loc"><input id="q" aria-label="Tìm nhân sự" placeholder="Tìm theo tên, mã hoặc tên đăng nhập" value="${esc(loc.q)}"><select id="dv" aria-label="Lọc đơn vị">${tuyChon([['', 'Tất cả đơn vị'], ...d.donVi], loc.dv)}</select><select id="loai" aria-label="Lọc loại phiếu">${tuyChon([['', 'Tất cả loại phiếu'], 'GV', 'HCHTPV'], loc.loai)}</select></div>
      <p class="phu" id="so"></p><div class="cuon"><table><thead><tr><th>Họ tên</th><th>Vị trí và loại phiếu</th><th>Tài khoản</th><th><span class="phu">Thao tác</span></th></tr></thead><tbody id="ds"></tbody></table></div>`));
    const veDS = () => {
      Object.assign(loc, { q: $('#q').value, dv: $('#dv').value, loai: $('#loai').value }); kho.ghi('locNS', loc);
      const q = khongDau(loc.q.trim());
      const ds = d.nguoi.filter(n => (!q || khongDau([n.hoTen, n.ma, n.tenDangNhap].join(' ')).includes(q)) && (!loc.dv || n.donVi === loc.dv || n.viTri.some(v => v.donVi === loc.dv)) && (!loc.loai || n.viTri.some(v => v.loaiPhieu === loc.loai)));
      $('#so').textContent = ds.length + ' người';
      $('#ds').innerHTML = ds.map(n => `<tr><th scope="row">${esc(n.hoTen)}<div class="phu nho">${esc(n.ma)}, ${esc(n.donVi)}</div></th>
        <td>${n.viTri.map(v => `<div>${esc(v.donVi)}, ${esc(v.chucDanh)} (${v.loaiPhieu})${v.nguoiCham ? `<span class="phu nho"> chấm: ${esc(v.nguoiCham === n.ma ? 'tự duyệt' : ten[v.nguoiCham] || v.nguoiCham)}</span>` : ''}</div>`).join('') || '<span class="nhan-tt v">Chưa có vị trí</span>'}</td>
        <td>${n.khoa ? '<span class="nhan-tt v">Đã khóa</span>' : !n.tenDangNhap ? '<span class="nhan-tt v">Chưa có tên đăng nhập</span>' : n.taiKhoan === 'co' ? '<span class="nhan-tt x">Đang dùng</span>' : '<span class="nhan-tt v">Chưa đổi mật khẩu</span>'}<div class="phu nho">${esc(n.tenDangNhap)}</div></td>
        <td>${n.suaDuoc || n.viTri.some(v => v.suaDuoc) ? `<button data-sua="${esc(n.ma)}">Sửa</button>` : '<span class="phu nho">Chỉ xem</span>'}</td></tr>`).join('') || '<tr><td colspan="4">Không tìm thấy ai.</td></tr>';
    };
    $('#q').oninput = $('#dv').onchange = $('#loai').onchange = veDS;
    // HR đơn vị chỉ chọn trong đơn vị mình; HR tổng gõ được đơn vị mới
    const oDV = (nhan, gt) => d.laTong ? o('donVi', nhan, gt, 'list="dsdv" required') : chon('donVi', nhan, d.donVi, gt);
    const goiY = `<datalist id="dsdv">${d.donVi.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
    const formNguoi = (n = {}) => `${o('hoTen', 'Họ tên', n.hoTen, 'required')}${o('tenDangNhap', 'Tên đăng nhập', n.tenDangNhap, 'required autocapitalize="none" autocomplete="off"')}${o('email', 'Email', n.email, 'type="email"')}
      ${oDV('Đơn vị công tác', n.donVi)}${o('ngayVaoLam', 'Ngày vào làm', n.ngayVaoLam, 'type="date"')}${goiY}`;
    const lai = async m => { await veTrang(true); if (m) { const b = app.querySelector(`[data-sua="${CSS.escape(m)}"]`); if (b) b.click(); } };
    $('#them').onclick = () => moHop(`<h2>Thêm nhân sự</h2>${formNguoi()}<p class="phu">Lưu xong, bạn thêm vị trí cho người này. Mật khẩu lần đầu trùng tên đăng nhập.</p>`, async f => { const r = await goi('luuNguoi', f); kho.ghi('locNS', { q: r.ma, dv: '', loai: '' }); setTimeout(() => lai(r.ma)); });
    const suaViTri = (n, v = {}) => moHop(`<h2>${v.khoa ? 'Sửa' : 'Thêm'} vị trí: ${esc(n.hoTen)}</h2>${oDV('Đơn vị', v.donVi ?? n.donVi)}${o('chucDanh', 'Chức danh', v.chucDanh, 'required')}
      ${chon('vaiTro', 'Vai trò', ['Nhân viên', 'Trưởng đơn vị', ...(d.laTong ? [['HR', 'HR đơn vị'], 'HR tổng'] : [])], v.vaiTro)}${chon('loaiPhieu', 'Loại phiếu', [['HCHTPV', 'HCHTPV: ' + TEN_LOAI.HCHTPV], ['GV', 'GV: ' + TEN_LOAI.GV]], v.loaiPhieu)}
      ${chon('nguoiCham', 'Người chấm', [['', 'Trưởng đơn vị chấm (mặc định)'], ...d.nguoi.filter(x => !x.khoa || x.ma === v.nguoiCham).map(x => [x.ma, x.hoTen + (x.ma === n.ma ? ' (tự duyệt)' : '')]), ...(v.nguoiCham && !d.nguoi.some(x => x.ma === v.nguoiCham) ? [[v.nguoiCham, ten[v.nguoiCham]]] : [])], v.nguoiCham)}
      ${o('donViCham', 'Hiện trong mục (nếu chọn người chấm riêng)', v.donViCham, 'list="dsdv"')}${goiY}${v.khoa ? '<button type="button" class="nguy" data-xoa>Xóa vị trí này</button>' : ''}`,
      async f => { await goi('luuViTri', { ma: n.ma, khoaCu: v.khoa || '', ...f }); bao('Đã lưu vị trí'); setTimeout(() => lai(n.ma)); });
    $('#ds').onclick = e => {
      const b = e.target.closest('[data-sua]'); if (!b) return;
      const n = d.nguoi.find(x => x.ma === b.dataset.sua);
      moHop(`<h2>Sửa: ${esc(n.hoTen)}</h2>${n.suaDuoc ? formNguoi(n) + chon('khoa', 'Trạng thái', [['', 'Đang làm'], ['1', 'Đã khóa (nghỉ việc)']], n.khoa ? '1' : '') : '<p class="phu">Tài khoản này do HR tổng hoặc HR của đơn vị công tác quản lý. Bạn chỉ sửa được vị trí thuộc đơn vị mình.</p>'}
        <div class="o"><span class="nhan">Vị trí</span>${n.viTri.map((v, i) => `<div class="hang"><span>${esc(v.donVi)}<br><span class="phu nho">${esc(v.chucDanh)}, ${esc(v.vaiTro)}, phiếu ${v.loaiPhieu}</span></span>${v.suaDuoc ? `<button type="button" class="chu" data-vt="${i}">Sửa</button>` : ''}</div>`).join('')}
        ${n.suaDuoc ? '<button type="button" data-vt="moi">Thêm vị trí</button>' : ''}</div>${n.suaDuoc ? '<button type="button" data-mk>Đặt lại mật khẩu</button>' : ''}`,
        !n.suaDuoc ? null : async f => { await goi('luuNguoi', { ma: n.ma, ...f, khoa: !!f.khoa }); bao('Đã lưu'); setTimeout(() => lai()); });
      hop.querySelectorAll('[data-vt]').forEach(x => { x.onclick = () => {
        const v = n.viTri[x.dataset.vt]; suaViTri(n, v);
        const xoa = $('[data-xoa]', hop);
        if (xoa) xoa.onclick = () => moHop(`<h2>Xóa vị trí này?</h2><p>${esc(n.hoTen)}: ${esc(v.donVi)}, ${esc(v.chucDanh)}, phiếu ${v.loaiPhieu}. Phiếu đã nộp các tháng trước vẫn được giữ.</p>`, async () => { await goi('xoaViTri', { khoa: v.khoa }); bao('Đã xóa vị trí'); setTimeout(() => lai(n.ma)); }, 'Xóa', 'nguy');
      }; });
      if (n.suaDuoc) $('[data-mk]', hop).onclick = () => moHop(`<h2>Đặt lại mật khẩu cho ${esc(n.hoTen)}?</h2><p>Mật khẩu sẽ trở về đúng tên đăng nhập: <b>${esc(n.tenDangNhap)}</b>. Mật khẩu cũ hết hiệu lực ngay, và người này phải đổi mật khẩu khi đăng nhập lại.</p>`, async () => {
        await goi('datLaiMatKhau', { ma: n.ma }); bao('Đã đặt lại mật khẩu'); setTimeout(() => lai());
      }, 'Đặt lại');
    };
    veDS();
  }

  async function hrBaoCao(ve) {
    const thang = thangHR(), d = await goi('baoCao', { thang, donVi: pvHR() }), ky = kho.lay('nguoiKy', localStorage) || {};
    const dem = l => d.dong.filter(p => p.loaiDuyet === l).length, cho = d.dong.filter(p => p.trangThai === 'CHO_DUYET').length;
    ve(trangHR('hr/baocao', `<div class="tren"><div><h1>Báo cáo tháng ${tenThang(thang)}</h1><p class="phu">${d.dong.length} phiếu đã nộp${cho ? `, ${cho} phiếu chưa duyệt nên chưa có trong file` : ''}</p></div>${oThang(thang)}</div>${oPhamVi(d)}
      <div class="so-lon">${['A+', 'A', 'B', 'C'].map(l => `<div class="the"><span class="phu">Loại ${l}</span><b>${dem(l)}</b></div>`).join('')}</div>
      <form class="the" id="xuat"><h2>Xuất Excel theo mẫu</h2>${chon('chiMucA', 'Nội dung', [['1', 'Chi thu nhập tăng thêm mức A (loại A+ và A)'], ['', 'Tất cả kết quả đánh giá']], '1')}
        ${chon('loaiPhieu', 'Loại phiếu', [['', 'Cả hai loại phiếu'], ['GV', TEN_LOAI.GV], ['HCHTPV', TEN_LOAI.HCHTPV]])}${o('ngay', 'Ngày lập', new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), 'type="date" required')}
        ${o('nguoiLap', 'Người lập bảng', ky.nguoiLap)}${o('phoPhong', 'Phó Trưởng phòng Tổ chức - Nhân sự', ky.phoPhong)}${o('hieuTruong', 'Hiệu trưởng', ky.hieuTruong)}
        <p class="phu">Cột CCCD và cột Hiệu trưởng phê duyệt để trống, vì hệ thống không lưu hai thông tin này.</p><p class="loi" role="alert"></p><button class="chinh">Tải file Excel</button></form>
      <div class="cuon"><table><thead><tr><th>Họ tên</th><th>Đơn vị</th><th>Phiếu</th><th class="phai">Tự chấm</th><th class="phai">Duyệt</th><th>Trạng thái</th></tr></thead><tbody>${d.dong.map(p => `<tr><th scope="row">${esc(p.hoTen)}</th><td>${esc(p.donVi)}</td><td>${p.loaiPhieu}</td><td class="phai so">${so(p.tong)} (${p.loai})</td><td class="phai so">${p.loaiDuyet ? `${so(p.diemDuyet)} (${p.loaiDuyet})` : ''}</td><td>${nhanTT(p)}</td></tr>`).join('') || '<tr><td colspan="6">Chưa có phiếu nào.</td></tr>'}</tbody></table></div>`));
    ganThang(); ganPhamVi();
    $('#xuat').onsubmit = e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      kho.ghi('nguoiKy', { nguoiLap: f.nguoiLap, phoPhong: f.phoPhong, hieuTruong: f.hieuTruong }, localStorage);
      lam($('button', e.target), async () => { bao(`Đã xuất ${await xuatExcel(d.dong, { thang, donVi: d.phamVi, ...f })} dòng`); }, $('.loi', e.target));
    };
  }

  async function hrNhatKy(ve) {
    const ds = await goi('nhatKy');
    ve(trangHR('hr/nhatky', `<div><h1>Nhật ký</h1><p class="phu">300 việc gần nhất</p></div><div class="cuon"><table><thead><tr><th>Thời gian</th><th>Người làm</th><th>Việc</th><th>Chi tiết</th></tr></thead><tbody>${ds.map(x => `<tr><td class="so">${esc(ngay(x.luc) + x.luc.slice(10, 16))}</td><td>${esc(x.hoTen)}</td><td>${esc(x.viec)}</td><td>${esc(x.chiTiet)}</td></tr>`).join('') || '<tr><td colspan="4">Chưa có gì.</td></tr>'}</tbody></table></div>`));
  }

  async function hrNam(ve) {
    const nayNam = new Date().getFullYear(), nam = kho.lay('namHR') || (new Date().getMonth() < 6 ? nayNam - 1 : nayNam);
    const d = await goi('namXem', { nam: Math.max(2026, nam) }), s = d.saoLuu, khoaDu = d.daHetNam && !d.chuaKhoa.length, xong = s && s.daDon;
    const buoc = (n, t, m, ok, tt) => `<div class="the ${ok ? 'xanh' : 'vang'}"><h2>${n}. ${t}</h2><span class="nho">${m}</span><span class="dam">${tt}</span></div>`;
    ve(trangHR('hr/nam', `<div class="tren"><div><h1>Kết thúc năm ${d.nam}</h1><p class="phu">Chỉ làm khi phiếu tháng 12 đã duyệt xong</p></div><div class="o"><label for="nam">Năm</label><select id="nam" class="chon-thang">${tuyChon(Array.from({ length: Math.max(1, nayNam - 2025) }, (_, i) => 2026 + i), d.nam)}</select></div></div>
      <div class="so-lon">${buoc(1, 'Khóa sổ', d.chuaKhoa.length ? 'Còn: ' + d.chuaKhoa.map(tenThang).join(', ') : 'Các tháng đã khóa', khoaDu, khoaDu ? 'Đã xong' : 'Chưa xong')}${buoc(2, 'Sao lưu', s ? 'File ' + esc(s.ten) : 'Lưu thành file riêng', !!s, s ? 'Đã xong' : 'Chưa làm')}${buoc(3, 'Đối chiếu', 'So từng ô bản gốc với bản sao', !!s && (s.khop || !!xong), s ? s.khop || xong ? 'Khớp' : 'Đã thay đổi, cần sao lưu lại' : 'Chưa làm')}${buoc(4, 'Dọn dữ liệu', 'Xóa phiếu, nhật ký năm cũ', !!xong, xong ? 'Đã xong' : 'Chưa làm')}</div>
      ${s ? `<div class="cuon"><table><thead><tr><th>Dữ liệu năm ${d.nam}</th><th class="phai">Đang có</th><th class="phai">Bản sao</th></tr></thead><tbody><tr><th scope="row">Phiếu đánh giá</th><td class="phai so">${d.soPhieu}</td><td class="phai so">${s.soPhieu}</td></tr><tr><th scope="row">Nhật ký</th><td class="phai so">${d.soNhatKy}</td><td class="phai so">${s.soNhatKy}</td></tr></tbody></table></div><p><a href="${esc(s.link)}" target="_blank" rel="noopener">Mở bản lưu ${esc(s.ten)}</a></p>` : `<p>Năm ${d.nam} đang có ${d.soPhieu} phiếu${d.choDuyet ? `, trong đó <b>${d.choDuyet} phiếu chưa duyệt</b>` : ''}.</p>`}
      <div class="the"><p><b>Giữ nguyên, không xóa:</b> nhân sự, tài khoản, vị trí, cấu hình và toàn bộ đơn nghỉ phép (tính theo năm học).</p></div>
      ${xong ? '' : `<div class="nhom"><button id="sao" class="${s && s.khop ? '' : 'chinh'}"${khoaDu && d.soPhieu ? '' : ' disabled'}>${s ? 'Sao lưu lại' : 'Sao lưu và đối chiếu'}</button></div>
      <form class="the" id="don"><label for="cf">Nhập DON ${d.nam} để xác nhận dọn dữ liệu năm cũ</label><input id="cf" autocomplete="off" placeholder="DON ${d.nam}"><p class="phu">Hãy mở bản lưu xem trước. Sau khi dọn, dữ liệu năm ${d.nam} chỉ còn trong bản lưu.</p><p class="loi" role="alert"></p><button class="chinh nguy" disabled>Dọn dữ liệu ${d.nam}</button></form>`}`));
    $('#nam').onchange = e => { kho.ghi('namHR', Number(e.target.value)); veTrang(true); };
    if (xong) return;
    $('#sao').onclick = e => lam(e.currentTarget, async () => { await goi('namSaoLuu', { nam: d.nam }); bao('Đã sao lưu, số liệu khớp'); veTrang(true); });
    const f = $('#don'), b = $('button', f);
    $('#cf').oninput = e => { b.disabled = !(s && s.khop && khoaDu && e.target.value.trim().toUpperCase() === 'DON ' + d.nam); };
    f.onsubmit = e => { e.preventDefault(); lam(b, async () => { await goi('namDon', { nam: d.nam, xacNhan: $('#cf').value }); bao('Đã dọn xong'); veTrang(true); }, $('.loi', f)); };
  }

  // ---------- Điều hướng ----------
  const DUONG = [[/^$/, trangChu], [/^lichsu$/, lichSu], [/^phieu\/(\d{4}-\d\d)\/(.+)$/, phieu], [/^duyet(?:\/(\d{4}-\d\d))?$/, dsDuyet], [/^cham\/(\w+)$/, cham],
    [/^nghiphep(?:\/(\d{4}))?$/, nghiPhep], [/^nghiphep\/duyet$/, duyetNghi], [/^hr\/nghiphep$/, hrNghiPhep], [/^hr\/ngaynghi$/, hrNgayNghi],
    [/^hr$/, hrKy], [/^hr\/nhansu$/, hrNhanSu], [/^hr\/baocao$/, hrBaoCao], [/^hr\/nhatky$/, hrNhatKy], [/^hr\/nam$/, hrNam]];

  async function veTrang(giuCho) {
    if (!token) return dangNhap();
    const lan = ++luot, h = location.hash.replace(/^#\/?/, '');
    if (!giuCho) { app.innerHTML = '<p class="cho">Đang tải…</p>'; scrollTo(0, 0); }
    // Bỏ kết quả về trễ khi người dùng đã sang trang khác
    const ve = html => { if (lan !== luot) throw Object.assign(new Error(), { ma: 'CU' }); app.className = ''; app.innerHTML = html; };
    try {
      for (const [mau, f] of DUONG) {
        const m = mau.exec(h);
        if (m) {
          if (!toi && (f === phieu || h.startsWith('hr'))) toi = (await goi('trangChu')).nguoi;
          return await f(ve, ...m.slice(1).map(x => x && decodeURIComponent(x)));
        }
      }
      location.hash = '#/';
    } catch (e) {
      if (e.ma === 'CU' || !token || lan !== luot) return;
      app.innerHTML = `<main class="than"><section class="the"><h2>Chưa mở được trang</h2><p>${esc(e.message)}</p><div class="nhom"><button class="chinh" data-thu>Thử lại</button><a class="nut" href="#/">Về trang chủ</a><button class="chu" data-thoat>Đăng xuất</button></div></section></main>`;
    }
  }
  addEventListener('hashchange', () => { if (hop.open) hop.close(); veTrang(); });
  app.addEventListener('click', e => {
    if (e.target.closest('[data-thoat]')) thoat();
    else if (e.target.closest('[data-thu]')) veTrang();
    else if (e.target.closest('[data-doi-mk]')) moHop(`<h2>Đổi mật khẩu</h2>${o('cu', 'Mật khẩu hiện tại', '', 'type="password" autocomplete="current-password" required')}${o('moi', 'Mật khẩu mới (ít nhất 8 ký tự)', '', 'type="password" autocomplete="new-password" minlength="8" required')}${o('moi2', 'Nhập lại mật khẩu mới', '', 'type="password" autocomplete="new-password" required')}`,
      async f => { haiLan(f); const r = await goi('doiMatKhau', { cu: f.cu, moi: f.moi }); token = r.token; kho.ghi('token', token); bao('Đã đổi mật khẩu'); });
  });
  veTrang();
})();
