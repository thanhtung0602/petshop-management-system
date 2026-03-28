
const sql = require('mssql/msnodesqlv8'); 
const ExcelJS = require('exceljs');

exports.exportReport = async (req, res) => {
    try {
        // 1. Lấy kết nối CSDL từ biến toàn cục
        const pool = req.app.locals.db;
        if (!pool) {
            return res.status(500).send("Chưa kết nối CSDL!");
        }

        // 2. Truy vấn dữ liệu THẬT từ bảng DonHang và KhachHang
        const result = await pool.request().query(`
            SELECT 
                dh.SoDonHang, 
                dh.NgayDat, 
                kh.TenHienThi, 
                dh.TongTien, 
                dh.TrangThai 
            FROM DonHang dh
            JOIN KhachHang kh ON dh.MaKhachHang = kh.MaKhachHang
            ORDER BY dh.NgayDat DESC
        `);

        const realOrders = result.recordset;

        // 3. Khởi tạo File Excel
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Báo Cáo Doanh Thu');

        // 4. Định nghĩa Cột (Header)
        worksheet.columns = [
            { header: 'STT', key: 'stt', width: 5 },
            { header: 'Mã Đơn', key: 'maDon', width: 20 },
            { header: 'Ngày Đặt', key: 'ngayDat', width: 20 },
            { header: 'Khách Hàng', key: 'khachHang', width: 25 },
            { header: 'Tổng Tiền (VNĐ)', key: 'tongTien', width: 20 },
            { header: 'Trạng Thái', key: 'trangThai', width: 15 },
        ];

        // Style cho Header (Nền xanh, Chữ trắng, In đậm)
        const headerRow = worksheet.getRow(1);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF0070C0' } // Màu xanh dương đậm
        };

        // 5. Đổ dữ liệu thật vào file
        realOrders.forEach((order, index) => {
            // Format ngày tháng cho đẹp (dd/mm/yyyy)
            const dateObj = new Date(order.NgayDat);
            const dateString = `${dateObj.getDate()}/${dateObj.getMonth() + 1}/${dateObj.getFullYear()}`;

            worksheet.addRow({
                stt: index + 1,
                maDon: order.SoDonHang, // Dùng Số đơn hàng thật (VD: DH170...)
                ngayDat: dateString,
                khachHang: order.TenHienThi,
                tongTien: order.TongTien ? order.TongTien.toLocaleString('vi-VN') : '0',
                trangThai: order.TrangThai
            });
        });

        // 6. Tính tổng doanh thu
        const totalRevenue = realOrders.reduce((sum, item) => sum + (item.TongTien || 0), 0);
        
        // Thêm dòng tổng cộng
        worksheet.addRow({});
        const totalRow = worksheet.addRow({ 
            khachHang: 'TỔNG DOANH THU:', 
            tongTien: totalRevenue.toLocaleString('vi-VN') 
        });
        totalRow.font = { bold: true, color: { argb: 'FFFF0000' } }; // Chữ đỏ

        // 7. Gửi file về trình duyệt
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=' + 'BaoCao_DonHang_Realtime.xlsx');

        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error('Lỗi xuất Excel:', error);
        res.status(500).send('Lỗi Server khi xuất báo cáo');
    }
};