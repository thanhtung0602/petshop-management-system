const express = require('express');
const router = express.Router();
const sql = require('mssql/msnodesqlv8');

// ==================================================================
// 1. CÁC API LẤY DỮ LIỆU (GET)
// ==================================================================

// Lấy lịch sử đơn hàng của khách
router.get('/lich-su/:maKhachHang', async (req, res) => {
    try {
        const { maKhachHang } = req.params;
        const db = req.app.locals.db;
        
        // Lấy thông tin đơn hàng + Chi tiết sản phẩm trong đơn đó (dùng JSON sub-query nếu cần, hoặc query đơn giản)
        const result = await new sql.Request(db)
            .input('mkh', sql.Int, maKhachHang)
            .query(`
                SELECT MaDonHang, NgayDat, TongTien, TrangThai, GhiChu 
                FROM DonHang 
                WHERE MaKhachHang = @mkh 
                ORDER BY NgayDat DESC
            `);
            
        res.json(result.recordset);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Lấy danh sách thông báo của 1 User (Admin hoặc Khách đều dùng được)
router.get('/thong-bao/:maNguoiDung', async (req, res) => {
    try {
        const { maNguoiDung } = req.params;
        const db = req.app.locals.db;

        const result = await new sql.Request(db)
            .input('uid', sql.Int, maNguoiDung)
            .query(`
                SELECT * FROM Notifications 
                WHERE MaNguoiDung = @uid 
                ORDER BY NgayTao DESC
            `);

        res.json(result.recordset);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Đánh dấu thông báo là đã xem
router.put('/thong-bao/da-xem/:maThongBao', async (req, res) => {
    try {
        const { maThongBao } = req.params;
        const db = req.app.locals.db;

        await new sql.Request(db)
            .input('id', sql.Int, maThongBao)
            .query("UPDATE Notifications SET DaXem = 1 WHERE MaThongBao = @id");

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ==================================================================
// 2. API TẠO ĐƠN HÀNG (CÓ THÔNG BÁO CHO ADMIN)
// ==================================================================
router.post('/tao-moi', async (req, res) => {
    try {
        const { maKhachHang, tongTien, ghiChu } = req.body;
        const db = req.app.locals.db; // Lấy kết nối từ biến toàn cục

        // 1. Tìm tất cả Admin & Quản lý để gửi thông báo
        const adminRes = await new sql.Request(db).query("SELECT MaTaiKhoan FROM TaiKhoan WHERE VaiTro IN ('admin', 'nhanvien')");
        const listAdmins = adminRes.recordset; 

        // 2. Bắt đầu Transaction (Để đảm bảo tạo đơn xong mới tạo thông báo)
        const transaction = new sql.Transaction(db);
        await transaction.begin();

        try {
            // A. Lưu Đơn Hàng vào DB
            const orderRes = await new sql.Request(transaction)
                .input('maKhachHang', sql.Int, maKhachHang)
                .input('tongTien', sql.Decimal(18, 0), tongTien)
                .input('ghiChu', sql.NVarChar, ghiChu)
                .query("INSERT INTO DonHang (MaKhachHang, TongTien, GhiChu, TrangThai, NgayDat) OUTPUT INSERTED.MaDonHang VALUES (@maKhachHang, @tongTien, @ghiChu, N'ChoDuyet', GETDATE())");

            const newId = orderRes.recordset[0].MaDonHang;

            // B. Lưu thông báo vào DB cho TỪNG Admin tìm thấy
            // Dùng vòng lặp for...of để await hoạt động đúng trong transaction
            for (const admin of listAdmins) {
                await new sql.Request(transaction)
                    .input('uid', sql.Int, admin.MaTaiKhoan)
                    .input('title', sql.NVarChar, '📦 Đơn hàng mới')
                    .input('msg', sql.NVarChar, `Khách hàng mã ${maKhachHang} vừa đặt đơn #${newId}. Tổng tiền: ${tongTien}`)
                    .query("INSERT INTO Notifications (MaNguoiDung, TieuDe, NoiDung, LoaiThongBao, NgayTao, DaXem) VALUES (@uid, @title, @msg, 'order', GETDATE(), 0)");
            }

            // Cam kết giao dịch (Lưu vĩnh viễn vào DB)
            await transaction.commit();

            // C. BẮN SOCKET REAL-TIME (Gửi ngay lập tức không cần F5)
            const io = req.app.get('socketio'); 
            if (io) {
                listAdmins.forEach(admin => {
                    // Gửi sự kiện đến room riêng của từng admin
                    io.to(`user_${admin.MaTaiKhoan}`).emit('new_notification', {
                        title: '📦 Đơn hàng mới',
                        message: `Khách hàng mã ${maKhachHang} vừa đặt đơn #${newId}.`
                    });
                });
            }

            res.json({ success: true, message: 'Đặt hàng thành công, vui lòng chờ duyệt!' });

        } catch (err) {
            // Nếu có lỗi, hoàn tác mọi thứ
            await transaction.rollback();
            throw err;
        }

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: err.message });
    }
});

// ==================================================================
// 3. API DUYỆT ĐƠN (CÓ THÔNG BÁO NGƯỢC LẠI CHO KHÁCH)
// ==================================================================
router.post('/duyet-don', async (req, res) => {
    try {
        const { maDonHang } = req.body;
        const db = req.app.locals.db;

        // 1. Tìm chủ nhân của đơn hàng này là ai (để gửi thông báo)
        const userRes = await new sql.Request(db)
            .input('mdh', sql.Int, maDonHang)
            .query(`
                SELECT kh.MaTaiKhoan, kh.TenHienThi 
                FROM DonHang dh 
                JOIN KhachHang kh ON dh.MaKhachHang = kh.MaKhachHang 
                WHERE dh.MaDonHang = @mdh
            `);

        if (userRes.recordset.length === 0) return res.status(404).json({ message: "Không tìm thấy đơn hàng hoặc khách hàng" });
        
        const maChuDon = userRes.recordset[0].MaTaiKhoan;
        const tenKhach = userRes.recordset[0].TenHienThi;

        // 2. Transaction Update + Notify
        const transaction = new sql.Transaction(db);
        await transaction.begin();

        try {
            // A. Update Trạng thái đơn
            await new sql.Request(transaction)
                .input('mdh', sql.Int, maDonHang)
                .query("UPDATE DonHang SET TrangThai = N'DaDuyet' WHERE MaDonHang = @mdh");

            // B. Lưu thông báo vào DB cho Khách
            await new sql.Request(transaction)
                .input('uid', sql.Int, maChuDon)
                .input('title', sql.NVarChar, '✅ Đơn hàng đã duyệt')
                .input('msg', sql.NVarChar, `Chào ${tenKhach}, đơn hàng #${maDonHang} của bạn đã được xác nhận và đang xử lý.`)
                .query("INSERT INTO Notifications (MaNguoiDung, TieuDe, NoiDung, LoaiThongBao, NgayTao, DaXem) VALUES (@uid, @title, @msg, 'order', GETDATE(), 0)");

            await transaction.commit();

            // C. BẮN SOCKET REAL-TIME CHO KHÁCH
            const io = req.app.get('socketio');
            if (io) {
                io.to(`user_${maChuDon}`).emit('new_notification', {
                    title: '✅ Đơn hàng đã duyệt',
                    message: `Đơn hàng #${maDonHang} của bạn đã được xác nhận.`
                });
            }

            res.json({ success: true, message: 'Duyệt đơn thành công!' });

        } catch (err) {
            await transaction.rollback();
            throw err;
        }
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;