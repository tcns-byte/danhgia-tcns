// Xuất bảng tổng hợp theo mẫu của Phòng Tổ chức - Nhân sự (14 cột, khổ ngang A4).
(function () {
  const RONG = [5.4, 17.4, 24.7, 15, 23.4, 14, 35.7, 12, 14.7, 31.7, 13, 14.7, 31, 12.3];
  const COT = ['STT', 'MANV', 'Họ và tên', 'CCCD', 'Chức danh', 'Bộ môn', 'Đơn vị', 'Điểm tự đánh giá', 'Tự đánh giá', 'Ý kiến của cá nhân',
    'Điểm Trưởng ĐV phê duyệt', 'Trưởng ĐV phê duyệt', 'Ý kiến của Trưởng đơn vị', 'Hiệu trưởng \nphê duyệt'];
  const DOI_TUONG = { GV: 'Giảng viên, Nghiên cứu viên, Trợ giảng', HCHTPV: 'viên chức người lao động Khối hành chính, phục vụ, hỗ trợ',
    '': 'viên chức, người lao động, giảng viên, nghiên cứu viên, trợ giảng' };

  function taiThuVien() {
    if (window.ExcelJS) return Promise.resolve();
    return new Promise((ok, hong) => {
      const s = document.createElement('script');
      s.src = 'vendor/exceljs.min.js'; s.onload = ok; s.onerror = () => hong(new Error('Không tải được phần xuất Excel'));
      document.head.append(s);
    });
  }

  async function taiVe(wb, ten) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = ten; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /** Hai trang: phép từng người và danh sách đơn */
  window.xuatNghiPhep = async function (d, namHoc, tenTT) {
    await taiThuVien();
    const wb = new ExcelJS.Workbook(), ngay = s => String(s || '').slice(0, 10).split('-').reverse().join('/'), BUOI = { SANG: 'Sáng', CHIEU: 'Chiều' };
    const trang = (ten, cot, dong) => {
      const ws = wb.addWorksheet(ten, { views: [{ state: 'frozen', ySplit: 1 }] });
      ws.columns = cot.map(([header, width]) => ({ header, width, style: { font: { name: 'Times New Roman', size: 12 }, alignment: { vertical: 'top', wrapText: true } } }));
      ws.addRows(dong); ws.getRow(1).font = { name: 'Times New Roman', size: 12, bold: true }; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cot.length } };
    };
    trang('Phep tung nguoi', [['Mã NV', 10], ['Họ tên', 28], ['Đơn vị', 38], ['Ngày vào làm', 14], ['Thâm niên', 11], ['Được nghỉ', 11], ['Đã dùng', 10], ['Đang chờ', 10], ['Còn lại', 10], ['Nghỉ bù hè', 11]],
      d.quy.map(q => [q.ma, q.hoTen, q.donVi, ngay(q.vao), q.thamNien, q.tieuChuan, q.daDung, q.dangCho, q.conLai, q.buHe]));
    trang('Don nghi', [['Mã NV', 10], ['Họ tên', 28], ['Đơn vị', 38], ['Từ ngày', 13], ['Đến ngày', 13], ['Buổi', 8], ['Số ngày', 9], ['Loại', 13], ['Lý do', 36], ['Trạng thái', 20], ['Người duyệt', 24], ['HR xác nhận', 24]],
      d.don.map(x => [x.ma, x.hoTen, x.donVi, ngay(x.tu), ngay(x.den), BUOI[x.buoi] || '', x.soNgay, x.loai === 'BU_HE' ? 'Nghỉ bù hè' : 'Phép năm', x.lyDo, tenTT(x), x.nguoiDuyet, x.nguoiXacNhan]));
    await taiVe(wb, 'Nghi_phep_nam_hoc_' + namHoc + '.xlsx');
  };

  /** dong: danh sách phiếu; o: { thang, donVi, loaiPhieu, chiMucA, ngay, nguoiLap, phoPhong, hieuTruong } */
  window.xuatExcel = async function (dong, o) {
    await taiThuVien();
    const [nam, th] = o.thang.split('-'), m = Number(th), vi = new Intl.Collator('vi');
    const ds = dong.filter(p => p.loaiDuyet && (!o.loaiPhieu || p.loaiPhieu === o.loaiPhieu) && (!o.chiMucA || p.loaiDuyet[0] === 'A'))
      .sort((a, b) => vi.compare(a.donVi, b.donVi) || vi.compare(a.hoTen, b.hoTen));
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('T' + m + '.' + nam.slice(2), { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      horizontalCentered: true, printTitlesRow: '4:4', margins: { left: .25, right: .25, top: .71, bottom: .5, header: .3, footer: .3 } } });
    ws.columns = RONG.map(width => ({ width }));
    const chu = (size, them) => ({ name: 'Times New Roman', size, ...them });
    const net = { style: 'thin' }, vien = { top: net, left: net, bottom: net, right: net };
    const giua = { horizontal: 'center', vertical: 'middle', wrapText: true };
    const dat = (vung, value, font, cao) => { ws.mergeCells(vung); const c = ws.getCell(vung.split(':')[0]); c.value = value; c.font = font; c.alignment = giua; if (cao) ws.getRow(c.row).height = cao; return c; };

    const [y, mo, d] = o.ngay.split('-');
    dat('A1:E1', { richText: [{ text: 'BỘ Y TẾ\n', font: chu(14) }, { text: 'ĐẠI HỌC Y DƯỢC \nTHÀNH PHỐ HỒ CHÍ MINH', font: chu(14, { bold: true }) }] }, chu(14), 78);
    dat('F1:N1', { richText: [{ text: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\n\n', font: chu(14, { bold: true }) },
      { text: 'Thành phố Hồ Chí Minh, ngày ' + d + ' tháng ' + mo + ' năm ' + y, font: chu(14, { italic: true }) }] }, chu(14));
    dat('A3:N3', (o.chiMucA ? 'BẢNG TỔNG HỢP CHI THU NHẬP TĂNG THÊM MỨC A' : 'BẢNG TỔNG HỢP KẾT QUẢ ĐÁNH GIÁ HIỆU QUẢ CÔNG VIỆC') +
      '\nDựa trên kết quả đánh giá ' + DOI_TUONG[o.loaiPhieu || ''] + '\nTháng ' + m + ' năm ' + nam, chu(16, { bold: true }), 80);
    COT.forEach((t, i) => { const c = ws.getRow(4).getCell(i + 1); c.value = t; c.font = chu(12, { bold: true }); c.alignment = giua; c.border = vien; });
    ws.getRow(4).height = 48;
    ws.getCell('A5').value = o.donVi || 'Các đơn vị'; ws.getCell('A5').font = chu(12, { bold: true }); ws.getRow(5).height = 26;
    for (let i = 1; i <= 14; i++) ws.getRow(5).getCell(i).border = vien;

    const soDong = (t, w) => String(t || '').split('\n').reduce((n, x) => n + Math.max(1, Math.ceil(x.length / (w * .9))), 0);
    ds.forEach((p, i) => {
      const r = ws.getRow(6 + i);
      [i + 1, p.ma, p.hoTen, null, p.chucDanh, null, p.donVi, p.tong, p.loai, p.canCu || null, p.diemDuyet, p.loaiDuyet, p.ghiChuDuyet || null, null].forEach((v, j) => {
        const c = r.getCell(j + 1);
        c.value = v; c.font = chu(12); c.border = vien;
        c.alignment = { horizontal: [7, 8, 10, 11, 13].includes(j) ? 'center' : 'left', vertical: 'top', wrapText: true };
      });
      r.height = Math.min(400, Math.max(32, 4 + 16 * Math.max(soDong(p.hoTen, 24.7), soDong(p.chucDanh, 23.4), soDong(p.donVi, 35.7), soDong(p.canCu, 31.7), soDong(p.ghiChuDuyet, 31))));
    });
    const r = 6 + ds.length;
    [['C', 'E', 'NGƯỜI LẬP BẢNG', o.nguoiLap], ['G', 'J', 'PHÒNG TỔ CHỨC - NHÂN SỰ\nKT. TRƯỞNG PHÒNG\nPHÓ TRƯỞNG PHÒNG', o.phoPhong], ['L', 'N', 'HIỆU TRƯỞNG', o.hieuTruong]].forEach(([a, b, t, ten]) => {
      dat(a + r + ':' + b + r, t, chu(14, { bold: true }), 84);
      dat(a + (r + 5) + ':' + b + (r + 5), ten || null, chu(14, { bold: true }), 20);
    });

    await taiVe(wb, (o.chiMucA ? 'Thu_nhap_tang_them_' : 'Ket_qua_danh_gia_') + (o.loaiPhieu ? o.loaiPhieu + '_' : '') + 'T' + m + '.' + nam + '.xlsx');
    return ds.length;
  };
})();
