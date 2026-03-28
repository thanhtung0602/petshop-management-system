const express = require('express');
const sql = require('mssql/msnodesqlv8');
const cors = require('cors');
const path = require('path');
const http = require('http');
const { Server } = require("socket.io");
const reportController = require('./route/reportController');

// ==================================================================
// 1. CẤU HÌNH APP VÀ SERVER (SERVER CONFIG)
// ==================================================================
const app = express();
const server = http.createServer(app); 
const io = new Server(server, { 
    cors: { origin: "*", methods: ["GET", "POST", "PUT", "DELETE"] } 
});

app.set('socketio', io); 

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Socket.io Realtime Config
io.on('connection', (socket) => {
    console.log('⚡ User connected: ' + socket.id);
    socket.on('join_room', (userId) => {
        socket.join(`user_${userId}`);
        console.log(`User ${userId} joined room: user_${userId}`);
    });
    socket.on('disconnect', () => {
        console.log('User disconnected: ' + socket.id);
    });
});

// Cấu hình kết nối SQL Server
// 1. Cấu hình Database 
const dbConfig = {
    connectionString: 'Driver={ODBC Driver 17 for SQL Server};Server=ASUS\\THANHTUNG;Database=QLPETSHOP;Trusted_Connection=yes;TrustServerCertificate=yes;'
};

async function startServer() {
    try {
        console.log('⏳ Đang kết nối SQL Server...');
        const pool = new sql.ConnectionPool(dbConfig);
        await pool.connect(); 
        
        console.log('✅ Kết nối SQL Server thành công!');
        app.locals.db = pool;
        const PORT = 3000;
        server.listen(PORT, () => {
            console.log(`🚀 Server đang chạy tại: http://localhost:${PORT}`);
        });
    } catch (err) {
        console.error('❌ LỖI KẾT NỐI DATABASE:', err);
    }
}
startServer();

// ==================================================================
// 2. NHÓM API TÀI KHOẢN (ACCOUNT API)
// ==================================================================

app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const pool = req.app.locals.db;
        const result = await pool.request()
            .input('user', sql.NVarChar, username)
            .input('pass', sql.NVarChar, password)
            .query(`SELECT MaTaiKhoan, HoTen, VaiTro FROM TaiKhoan WHERE TenDangNhap = @user AND MatKhauMaHoa = @pass AND TrangThai = 1`);

        if (result.recordset.length > 0) {
            res.json({ success: true, user: result.recordset[0] });
        } else {
            res.status(401).json({ success: false, message: "Sai tên đăng nhập hoặc mật khẩu!" });
        }
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==================================================================
// API ĐĂNG KÝ 
// ==================================================================
app.post('/api/register', async (req, res) => {
    
    const { hoTen, tenDangNhap, sdt, email, matKhau, vaiTro } = req.body; 
    
    const roleToSave = vaiTro || 'khachhang'; 

    try {
        const pool = req.app.locals.db;
        const transaction = new sql.Transaction(pool);
        await transaction.begin();

        try {
            // Kiểm tra trùng tên đăng nhập
            const check = await transaction.request().input('u', sql.NVarChar, tenDangNhap).query("SELECT Top 1 1 FROM TaiKhoan WHERE TenDangNhap = @u");
            if(check.recordset.length > 0) throw new Error("Tên đăng nhập đã tồn tại!");

            // Thêm vào bảng TaiKhoan
            const userRes = await transaction.request()
                .input('u', sql.NVarChar, tenDangNhap).input('p', sql.NVarChar, matKhau)
                .input('e', sql.NVarChar, email).input('n', sql.NVarChar, hoTen)
                .input('s', sql.NVarChar, sdt).input('role', sql.NVarChar, roleToSave)
                .query(`INSERT INTO TaiKhoan (TenDangNhap, MatKhauMaHoa, Email, HoTen, SoDienThoai, VaiTro, TrangThai, NgayTao) 
                        OUTPUT INSERTED.MaTaiKhoan VALUES (@u, @p, @e, @n, @s, @role, 1, GETDATE())`);

            const maTK = userRes.recordset[0].MaTaiKhoan;

            // Nếu là khách hàng thì thêm vào bảng KhachHang
            if (roleToSave === 'khachhang') {
                await transaction.request().input('mtk', sql.Int, maTK).input('n', sql.NVarChar, hoTen)
                    .input('s', sql.NVarChar, sdt).input('e', sql.NVarChar, email)
                    .query(`INSERT INTO KhachHang (MaTaiKhoan, TenHienThi, SoDienThoai, Email) VALUES (@mtk, @n, @s, @e)`);
            }

            await transaction.commit();
            res.json({ success: true, message: "Đăng ký thành công!" });
        } catch (err) {
            await transaction.rollback();
            throw err;
        }
    } catch (err) { 
        console.error("Lỗi đăng ký:", err); // Log lỗi ra terminal để dễ sửa
        res.status(500).json({ success: false, message: err.message }); 
    }
});

// ==================================================================
// 3. NHÓM API SẢN PHẨM & GIỎ HÀNG (PRODUCT & CART API)
// ==================================================================
app.get('/api/products/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await req.app.locals.db.request()
            .input('id', sql.Int, id)
            .query('SELECT * FROM SanPham WHERE MaSanPham = @id');
        
        if (result.recordset.length > 0) res.json(result.recordset[0]);
        else res.status(404).json({ message: "Không tìm thấy sản phẩm" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});
app.get('/api/products', async (req, res) => {
    try {
        const pool = req.app.locals.db;
        const result = await pool.request().query('SELECT * FROM SanPham WHERE KichHoat = 1 ORDER BY MaSanPham DESC');
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/services', async (req, res) => {
    try {
        const pool = req.app.locals.db;
        const result = await pool.request().query('SELECT * FROM DichVu');
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});
// API lấy chi tiết 1 dịch vụ (Để xem và đánh giá)
app.get('/api/services/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await req.app.locals.db.request()
            .input('id', sql.Int, id)
            .query('SELECT * FROM DichVu WHERE MaDichVu = @id');
        
        if (result.recordset.length > 0) res.json(result.recordset[0]);
        else res.status(404).json({ message: "Không tìm thấy dịch vụ" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});
app.post('/api/cart/add', async (req, res) => {
    const { maTaiKhoan, maSanPham, soLuong, type } = req.body;
    const itemType = type || 'product';

    try {
        const pool = req.app.locals.db;
        
        // 1. Lấy mã khách hàng
        const khRes = await pool.request().input('mtk', sql.Int, maTaiKhoan).query("SELECT MaKhachHang FROM KhachHang WHERE MaTaiKhoan = @mtk");
        if (khRes.recordset.length === 0) return res.status(404).json({ message: "Lỗi khách hàng" });
        const maKH = khRes.recordset[0].MaKhachHang;

        // 2. Lấy hoặc tạo giỏ hàng
        let ghRes = await pool.request().input('mkh', sql.Int, maKH).query("SELECT MaGioHang FROM GioHang WHERE MaKhachHang = @mkh");
        let maGioHang = ghRes.recordset.length === 0 ? 
            (await pool.request().input('mkh', sql.Int, maKH).input('mtk', sql.Int, maTaiKhoan).query("INSERT INTO GioHang (MaKhachHang, MaTaiKhoan, NgayTao) OUTPUT INSERTED.MaGioHang VALUES (@mkh, @mtk, GETDATE())")).recordset[0].MaGioHang : 
            ghRes.recordset[0].MaGioHang;

        // 3. Thêm vào chi tiết giỏ (Có xử lý LoaiHang)
        // Nếu là Pet thì số lượng luôn là 1 và không cộng dồn
        if (itemType === 'pet') {
            // Kiểm tra xem pet này đã có trong giỏ chưa
            const checkPet = await pool.request()
                .input('mgh', sql.BigInt, maGioHang)
                .input('msp', sql.Int, maSanPham)
                .query("SELECT 1 FROM ChiTietGioHang WHERE MaGioHang = @mgh AND MaSanPham = @msp AND LoaiHang = 'pet'");
            
            if (checkPet.recordset.length > 0) return res.json({ success: false, message: "Thú cưng này đã ở trong giỏ!" });

            await pool.request()
                .input('mgh', sql.BigInt, maGioHang)
                .input('msp', sql.Int, maSanPham)
                .query("INSERT INTO ChiTietGioHang (MaGioHang, MaSanPham, SoLuong, LoaiHang) VALUES (@mgh, @msp, 1, 'pet')");
        } else {
            // Logic cũ cho sản phẩm thường
            await pool.request()
                .input('mgh', sql.BigInt, maGioHang)
                .input('msp', sql.Int, maSanPham)
                .input('sl', sql.Int, soLuong)
                .query(`IF EXISTS (SELECT 1 FROM ChiTietGioHang WHERE MaGioHang = @mgh AND MaSanPham = @msp AND LoaiHang = 'product')
                        UPDATE ChiTietGioHang SET SoLuong = SoLuong + @sl WHERE MaGioHang = @mgh AND MaSanPham = @msp AND LoaiHang = 'product'
                        ELSE INSERT INTO ChiTietGioHang (MaGioHang, MaSanPham, SoLuong, LoaiHang) VALUES (@mgh, @msp, @sl, 'product')`);
        }

        res.json({ success: true, message: "Đã thêm vào giỏ!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.get('/api/cart', async (req, res) => {
    const { userId } = req.query; 
    try {
        const pool = req.app.locals.db;
        const khRes = await pool.request().input('mtk', sql.Int, userId).query("SELECT MaKhachHang FROM KhachHang WHERE MaTaiKhoan = @mtk");
        if (khRes.recordset.length === 0) return res.json([]); 
        const maKH = khRes.recordset[0].MaKhachHang;

        // Query gộp cả Sản phẩm và Thú cưng
        const result = await pool.request().input('mkh', sql.Int, maKH).query(`
            SELECT 
                ct.MaSanPham, 
                ct.SoLuong, 
                ct.LoaiHang,
                CASE WHEN ct.LoaiHang = 'pet' THEN tc.TenThuCung ELSE sp.TenSanPham END as TenSanPham,
                CASE WHEN ct.LoaiHang = 'pet' THEN tc.HinhAnh ELSE sp.HinhAnh END as HinhAnh,
                CASE WHEN ct.LoaiHang = 'pet' THEN tc.GiaBan ELSE sp.GiaBan END as GiaBan,
                CASE WHEN ct.LoaiHang = 'pet' THEN (tc.GiaBan * ct.SoLuong) ELSE (sp.GiaBan * ct.SoLuong) END as ThanhTien
            FROM GioHang gh
            JOIN ChiTietGioHang ct ON gh.MaGioHang = ct.MaGioHang
            LEFT JOIN SanPham sp ON ct.MaSanPham = sp.MaSanPham AND ct.LoaiHang = 'product'
            LEFT JOIN ThuCung tc ON ct.MaSanPham = tc.MaThuCung AND ct.LoaiHang = 'pet'
            WHERE gh.MaKhachHang = @mkh
        `);
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

app.delete('/api/cart/remove', async (req, res) => {
    const { maTaiKhoan, maSanPham } = req.body;
    try {
        const pool = req.app.locals.db;
        const khRes = await pool.request().input('mtk', sql.Int, maTaiKhoan).query("SELECT MaKhachHang FROM KhachHang WHERE MaTaiKhoan = @mtk");
        const maKH = khRes.recordset[0].MaKhachHang;

        await pool.request().input('mkh', sql.Int, maKH).input('msp', sql.Int, maSanPham)
            .query(`DELETE ct FROM ChiTietGioHang ct JOIN GioHang gh ON ct.MaGioHang = gh.MaGioHang WHERE gh.MaKhachHang = @mkh AND ct.MaSanPham = @msp`);
            
        res.json({ success: true, message: "Đã xóa sản phẩm!" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// ==================================================================
// 4. API THANH TOÁN (PAYMENT API)
// ==================================================================

// Kiểm tra mã giảm giá
app.get('/api/coupons/check', async (req, res) => {
    const { code } = req.query;
    try {
        const pool = req.app.locals.db;
        const result = await pool.request()
            .input('code', sql.VarChar, code)
            .query("SELECT PhanTramGiam FROM GiamGia WHERE MaCode = @code AND NgayHetHan >= GETDATE() AND TrangThai = 1");
        
        if(result.recordset.length > 0) {
            res.json({ success: true, discount: result.recordset[0].PhanTramGiam });
        } else {
            res.json({ success: false, message: "Mã không hợp lệ!" });
        }
    } catch (err) { res.status(500).send(err.message); }
});

// API TẠO ĐƠN HÀNG + TRỪ KHO + MÃ GIẢM GIÁ
app.post('/api/don-hang/thanh-toan-va-tao-moi', async (req, res) => {
    const { maKhachHang, couponCode, phuongThucTT, ghiChu, tenNguoiNhan, sdtNhan, diaChiGiao } = req.body;
    const pool = req.app.locals.db;

    try {
        // 1. TÌM ID KHÁCH HÀNG & TÊN KHÁCH
        const userRes = await pool.request().input('mtk', sql.Int, maKhachHang).query("SELECT MaKhachHang, HoTen FROM KhachHang KH JOIN TaiKhoan TK ON KH.MaTaiKhoan = TK.MaTaiKhoan WHERE TK.MaTaiKhoan = @mtk");
        if (userRes.recordset.length === 0) return res.status(404).json({ success: false, message: "Lỗi user!" });
        
        const realMaKH = userRes.recordset[0].MaKhachHang;
        const tenKhach = userRes.recordset[0].HoTen; 

        const transaction = new sql.Transaction(pool);
        await transaction.begin();

        try {
            // 2. LẤY GIỎ HÀNG
            const cartItems = await transaction.request().input('mtk', sql.Int, maKhachHang).query(`
                SELECT 
                    ct.MaSanPham, ct.SoLuong, ct.LoaiHang,
                    CASE WHEN ct.LoaiHang = 'pet' THEN tc.GiaBan ELSE s.GiaBan END as GiaBan,
                    CASE WHEN ct.LoaiHang = 'pet' THEN tc.TenThuCung ELSE s.TenSanPham END as TenSanPham,
                    CASE WHEN ct.LoaiHang = 'pet' THEN 1 ELSE s.MaDanhMuc END as MaDanhMuc,
                    CASE WHEN ct.LoaiHang = 'pet' THEN 1 ELSE ISNULL(s.SoLuongTon, 0) END as SoLuongTon
                FROM ChiTietGioHang ct 
                JOIN GioHang gh ON ct.MaGioHang = gh.MaGioHang 
                LEFT JOIN SanPham s ON ct.MaSanPham = s.MaSanPham AND ct.LoaiHang = 'product'
                LEFT JOIN ThuCung tc ON ct.MaSanPham = tc.MaThuCung AND ct.LoaiHang = 'pet'
                WHERE gh.MaTaiKhoan = @mtk
            `);
            
            if (cartItems.recordset.length === 0) throw new Error("Giỏ trống!");

            // Tính tiền & Coupon
            let tongTienHang = 0;
            let tienDuocGiam = 0;
            for (let item of cartItems.recordset) {
                if (item.SoLuong > item.SoLuongTon) throw new Error(`SP "${item.TenSanPham}" hết hàng.`);
                tongTienHang += item.SoLuong * item.GiaBan;
            }

            let giaGiam = 0;
            if (couponCode && couponCode.trim() !== "") {
                const couponRes = await transaction.request().input('code', sql.VarChar, couponCode).query("SELECT * FROM GiamGia WHERE MaCode = @code AND NgayHetHan >= GETDATE() AND TrangThai = 1");
                if (couponRes.recordset.length > 0) {
                    const coupon = couponRes.recordset[0];
                    cartItems.recordset.forEach(item => {
                        const tt = item.SoLuong * item.GiaBan;
                        const isPet = (item.MaDanhMuc == 1); 
                        if (coupon.LoaiApDung === 'ALL' || (coupon.LoaiApDung === 'PET' && isPet) || (coupon.LoaiApDung === 'PRODUCT' && !isPet)) {
                            tienDuocGiam += tt;
                        }
                    });
                    giaGiam = (tienDuocGiam * coupon.PhanTramGiam) / 100;
                }
            }

            // 3. TẠO ĐƠN HÀNG
            const soDonHang = "DH" + Date.now();
            const tongThanhToan = tongTienHang - giaGiam;

            const orderRes = await transaction.request()
                .input('mkh', sql.Int, realMaKH).input('sdh', sql.VarChar, soDonHang)
                .input('ttt', sql.Decimal(18, 0), tongThanhToan).input('gg', sql.Decimal(18, 0), giaGiam)
                .input('mgg', sql.VarChar, couponCode || null).input('pttt', sql.NVarChar, phuongThucTT || 'Tiền mặt').input('note', sql.NVarChar, ghiChu)
                .input('tenNhan', sql.NVarChar, tenNguoiNhan || null).input('sdtNhan', sql.VarChar, sdtNhan || null).input('diaChi', sql.NVarChar, diaChiGiao || null)
                .query(`INSERT INTO DonHang (MaKhachHang, SoDonHang, NgayDat, TongTien, GiaGiam, MaGiamGia, PhuongThucTT, TrangThai, GhiChu, TenNguoiNhan, SoDienThoaiNhan, DiaChiGiaoHang)
                        OUTPUT INSERTED.MaDonHang VALUES (@mkh, @sdh, GETDATE(), @ttt, @gg, @mgg, @pttt, N'ChoDuyet', @note, @tenNhan, @sdtNhan, @diaChi)`);

            const maDH = orderRes.recordset[0].MaDonHang;

            // 4. LƯU CHI TIẾT
            for (let item of cartItems.recordset) {
                const ttItem = item.SoLuong * item.GiaBan;
                await transaction.request()
                    .input('mdh', sql.Int, maDH)
                    .input('msp', sql.Int, item.MaSanPham) // Lưu ID (có thể là PetID hoặc ProductID)
                    .input('sl', sql.Int, item.SoLuong)
                    .input('gia', sql.Decimal(18, 0), item.GiaBan)
                    .input('tt', sql.Decimal(18, 0), ttItem)
                    .input('ten', sql.NVarChar, item.TenSanPham)
                    .query(`INSERT INTO ChiTietDonHang (MaDonHang, MaSanPham, SoLuong, GiaMua, DonGia, ThanhTien, TenSanPhamSnapshot) 
                            VALUES (@mdh, @msp, @sl, @gia, @gia, @tt, @ten)`);
                
                // Xử lý tồn kho:
                if (item.LoaiHang === 'pet') {
                    // Nếu là Thú cưng: Đánh dấu đã bán và gắn Mã Khách Hàng
                    await transaction.request()
                        .input('petId', sql.Int, item.MaSanPham)
                        .input('mkh', sql.Int, realMaKH)
                        .query("UPDATE ThuCung SET TrangThai = N'Đã bán', MaKhachHang = @mkh WHERE MaThuCung = @petId");
                } else {
                    // Nếu là Sản phẩm: Trừ số lượng
                    await transaction.request()
                        .input('msp', sql.Int, item.MaSanPham)
                        .input('sl', sql.Int, item.SoLuong)
                        .query("UPDATE SanPham SET SoLuongTon = SoLuongTon - @sl WHERE MaSanPham = @msp");
                }
            }

            // 5. XÓA GIỎ HÀNG
            await transaction.request().input('mtk', sql.Int, maKhachHang).query("DELETE ct FROM ChiTietGioHang ct JOIN GioHang gh ON ct.MaGioHang = gh.MaGioHang WHERE gh.MaTaiKhoan = @mtk");

            // --- 6. TẠO THÔNG BÁO (GỬI CHO CẢ NHANVIEN) ---
            
            // A. Thông báo cho KHÁCH HÀNG
            await transaction.request()
                .input('uid', sql.Int, maKhachHang)
                .input('tieude', sql.NVarChar, '🎉 Đặt hàng thành công')
                .input('noidung', sql.NVarChar, `Đơn hàng ${soDonHang} của bạn đang chờ duyệt.`)
                .query("INSERT INTO Notifications (MaNguoiDung, TieuDe, NoiDung, LoaiThongBao, NgayTao) VALUES (@uid, @tieude, @noidung, 'order', GETDATE())");

            // B. Thông báo cho ADMIN VÀ NHÂN VIÊN
            // Sửa câu query: WHERE VaiTro IN ('admin', 'nhanvien')
            const staffRes = await transaction.request().query("SELECT MaTaiKhoan FROM TaiKhoan WHERE VaiTro IN ('admin', 'nhanvien')");
            
            for (let staff of staffRes.recordset) {
                await transaction.request()
                    .input('uid', sql.Int, staff.MaTaiKhoan)
                    .input('tieude', sql.NVarChar, '📦 Đơn hàng mới')
                    .input('noidung', sql.NVarChar, `Khách ${tenKhach} vừa đặt đơn hàng mới: ${soDonHang}`)
                    .query("INSERT INTO Notifications (MaNguoiDung, TieuDe, NoiDung, LoaiThongBao, NgayTao) VALUES (@uid, @tieude, @noidung, 'order_staff', GETDATE())");
            }

            await transaction.commit();

            // 7. BẮN SOCKET REALTIME (CHO CẢ ADMIN VÀ NHÂN VIÊN)
            const io = req.app.get('socketio');
            if (io) {
                // Báo cho khách
                io.to(`user_${maKhachHang}`).emit('new_notification', { title: '🎉 Đặt hàng thành công', message: `Mã đơn: ${soDonHang}` });
                
                // Báo cho danh sách Admin + Nhân viên vừa tìm được
                staffRes.recordset.forEach(staff => {
                     io.to(`user_${staff.MaTaiKhoan}`).emit('new_notification', { title: '📦 Đơn hàng mới', message: `Từ khách: ${tenKhach}` });
                });
            }

            res.json({ success: true, message: "Đặt hàng thành công!" });

        } catch (inner) { await transaction.rollback(); throw inner; }
    } catch (err) { res.status(500).json({ message: err.message }); }
});
// --- API XÁC NHẬN GIAO HÀNG THÀNH CÔNG (HOÀN TẤT) ---
app.put('/api/don-hang/hoan-thanh', async (req, res) => {
    const { maDonHang } = req.body;
    try {
        const pool = req.app.locals.db;
        
        // 1. Cập nhật trạng thái
        await pool.request()
            .input('mdh', sql.Int, maDonHang)
            .query("UPDATE DonHang SET TrangThai = N'HoanThanh' WHERE MaDonHang = @mdh");

        // 2. Gửi thông báo cho khách (Nếu muốn)

        res.json({ success: true, message: "Đã cập nhật: Giao hàng thành công!" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});
// API hủy đơn
app.put('/api/don-hang/huy-don', async (req, res) => {
    try {
        const { maDonHang, maTaiKhoan } = req.body;
        const db = req.app.locals.db;
        const checkOrder = await new sql.Request(db).input('mdh', sql.Int, maDonHang).input('mtk', sql.Int, maTaiKhoan)
            .query(`SELECT dh.TrangThai FROM DonHang dh JOIN KhachHang kh ON dh.MaKhachHang = kh.MaKhachHang WHERE dh.MaDonHang = @mdh AND kh.MaTaiKhoan = @mtk`);

        if (checkOrder.recordset.length === 0) return res.status(404).json({ success: false, message: "Không tìm thấy đơn hàng!" });
        if (checkOrder.recordset[0].TrangThai !== 'ChoDuyet') return res.status(400).json({ success: false, message: "Không thể hủy đơn hàng đã xử lý!" });

        await new sql.Request(db).input('mdh', sql.Int, maDonHang).query("UPDATE DonHang SET TrangThai = N'DaHuy' WHERE MaDonHang = @mdh");
        
        res.json({ success: true, message: "Đã hủy đơn hàng!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// API lịch sử mua hàng
app.get('/api/don-hang/lich-su/:maTaiKhoan', async (req, res) => {
    try {
        const result = await req.app.locals.db.request().input('mtk', sql.Int, req.params.maTaiKhoan).query(`
            SELECT dh.MaDonHang, dh.NgayDat, dh.TongTien, dh.TrangThai, dh.SoDonHang 
            FROM DonHang dh JOIN KhachHang kh ON dh.MaKhachHang = kh.MaKhachHang 
            WHERE kh.MaTaiKhoan = @mtk ORDER BY dh.NgayDat DESC`);
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// API: Lấy chi tiết sản phẩm trong đơn hàng
app.get('/api/orders/:id/details', async (req, res) => {
    try {
        const { id } = req.params;
        const pool = req.app.locals.db;
        
        // Query này lấy cả thông tin sản phẩm VÀ thông tin người nhận từ bảng DonHang
        const result = await pool.request()
            .input('mdh', sql.Int, id)
            .query(`
                SELECT 
                    ct.MaSanPham, sp.TenSanPham, sp.HinhAnh, ct.SoLuong, ct.DonGia, ct.ThanhTien,
                    dh.TenNguoiNhan, dh.SoDienThoaiNhan, dh.DiaChiGiaoHang, dh.GhiChu
                FROM ChiTietDonHang ct
                JOIN DonHang dh ON ct.MaDonHang = dh.MaDonHang
                LEFT JOIN SanPham sp ON ct.MaSanPham = sp.MaSanPham
                WHERE ct.MaDonHang = @mdh
            `);
            
        res.json(result.recordset);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ==================================================================
// 5. NHÓM API ĐẶT LỊCH SPA (BOOKING)
// ==================================================================

app.post('/api/bookings', async (req, res) => {
    try {
        const { maKhachHang, maDichVu, ngayHen, gioHen, ghiChu } = req.body;
        const khRes = await req.app.locals.db.request().input('mtk', sql.Int, maKhachHang).query("SELECT MaKhachHang FROM KhachHang WHERE MaTaiKhoan = @mtk");
        await req.app.locals.db.request()
            .input('mkh', sql.Int, khRes.recordset[0].MaKhachHang).input('mdv', sql.Int, maDichVu)
            .input('time', sql.DateTime, `${ngayHen} ${gioHen}:00`).input('note', sql.NVarChar, ghiChu)
            .query("INSERT INTO LichHen (MaKhachHang, MaDichVu, ThoiGianHen, TrangThai, GhiChu) VALUES (@mkh, @mdv, @time, N'ChoDuyet', @note)");
        
        io.emit('new_notification', { title: '📅 Lịch hẹn mới', message: 'Có khách đặt lịch Spa!' });
        res.json({ success: true, message: "Đặt lịch thành công!" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/bookings/history/:maTaiKhoan', async (req, res) => {
    try {
        const result = await req.app.locals.db.request().input('mtk', sql.Int, req.params.maTaiKhoan).query(`
            SELECT lh.MaLichHen, dv.TenDichVu, lh.ThoiGianHen, lh.GhiChu, lh.TrangThai
            FROM LichHen lh JOIN KhachHang kh ON lh.MaKhachHang = kh.MaKhachHang
            JOIN DichVu dv ON lh.MaDichVu = dv.MaDichVu WHERE kh.MaTaiKhoan = @mtk ORDER BY lh.ThoiGianHen DESC`);
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

app.put('/api/bookings/huy-lich', async (req, res) => {
    try {
        const { maLichHen } = req.body;
        await req.app.locals.db.request().input('mlh', sql.Int, maLichHen).query("UPDATE LichHen SET TrangThai = N'DaHuy' WHERE MaLichHen = @mlh");
        res.json({ success: true, message: "Đã hủy lịch!" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// ==================================================================
// 6. NHÓM API ADMIN & THÔNG BÁO
// ==================================================================
app.get('/api/reports/export-excel', reportController.exportReport);
app.post('/api/admin/products', async (req, res) => {
    
    // Nhận thêm moTa từ body
    const { sku, ten, gia, danhMuc, hinhAnh, moTa } = req.body;
    try {
        await req.app.locals.db.request()
            .input('sku', sql.NVarChar, sku)
            .input('ten', sql.NVarChar, ten)
            .input('gia', sql.Decimal(18, 0), gia)
            .input('dm', sql.Int, danhMuc)
            .input('img', sql.NVarChar, hinhAnh)
            .input('desc', sql.NVarChar, moTa || '') // Input mô tả
            .query(`INSERT INTO SanPham (MaSKU, TenSanPham, GiaBan, MaDanhMuc, HinhAnh, MoTa, KichHoat, NgayTao, SoLuongTon) 
                    VALUES (@sku, @ten, @gia, @dm, @img, @desc, 1, GETDATE(), 100)`);
        res.json({ success: true, message: "Đã thêm sản phẩm thành công!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// 1. API Sửa sản phẩm
// --- API SỬA SẢN PHẨM  ---
app.put('/api/admin/products/update', async (req, res) => {
    // 1. Nhận dữ liệu từ Frontend gửi lên (CHÚ Ý: Phải có biến tonKho)
    const { id, sku, ten, gia, danhMuc, hinhAnh, moTa, tonKho } = req.body;
    
    // Debug: In ra xem server nhận được gì (Xem ở Terminal)
    console.log("Đang sửa SP:", id, " - Tồn kho mới:", tonKho); 

    try {
        const pool = req.app.locals.db;
        
        await pool.request()
            .input('id', sql.Int, id)
            .input('sku', sql.NVarChar, sku)
            .input('ten', sql.NVarChar, ten)
            .input('gia', sql.Decimal(18, 0), gia)
            .input('dm', sql.Int, danhMuc)
            .input('img', sql.NVarChar, hinhAnh)
            .input('desc', sql.NVarChar, moTa || '')
            
            .input('sl', sql.Int, tonKho) 
            .query(`
                UPDATE SanPham 
                SET MaSKU = @sku, 
                    TenSanPham = @ten, 
                    GiaBan = @gia, 
                    MaDanhMuc = @dm, 
                    HinhAnh = @img, 
                    MoTa = @desc,
                    SoLuongTon = @sl  -- Cập nhật cột SoLuongTon bằng giá trị @sl
                WHERE MaSanPham = @id
            `);

        res.json({ success: true, message: "Cập nhật thành công!" });

    } catch (err) { 
        console.error("Lỗi sửa sản phẩm:", err);
        res.status(500).json({ success: false, message: err.message }); 
    }
});

// 2. API Xóa sản phẩm (Soft Delete - Chỉ ẩn đi chứ không xóa mất)
app.delete('/api/admin/products/delete/:id', async (req, res) => {
    try {
        const { id } = req.params;
        // Chuyển KichHoat = 0 để ẩn khỏi trang chủ
        await req.app.locals.db.request().input('id', sql.Int, id)
            .query("UPDATE SanPham SET KichHoat = 0 WHERE MaSanPham = @id");
        res.json({ success: true, message: "Đã xóa (ẩn) sản phẩm!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// 3. API Lấy danh sách cho Admin (Lấy cả sản phẩm đã ẩn để Admin biết)
// --- API ADMIN: LẤY DANH SÁCH GỘP (SẢN PHẨM + THÚ CƯNG) ---
app.get('/api/admin/product-list', async (req, res) => {
    try {
        const pool = req.app.locals.db;

        // 1. Lấy Sản phẩm thường
        const products = await pool.request().query(`
            SELECT 
                MaSanPham as id, 
                MaSKU as sku, 
                TenSanPham as name, 
                GiaBan as price, 
                SoLuongTon as stock, 
                HinhAnh as image, 
                KichHoat as active, 
                'product' as type 
            FROM SanPham
        `);

        // 2. Lấy Thú cưng (Map các cột cho khớp với sản phẩm)
        const pets = await pool.request().query(`
            SELECT 
                MaThuCung as id, 
                CONCAT(Loai, ' - ', Giong) as sku,  -- Tự tạo SKU từ Loại + Giống
                TenThuCung as name, 
                GiaBan as price, 
                1 as stock,                         -- Thú cưng luôn tính tồn kho là 1
                HinhAnh as image, 
                CASE WHEN TrangThai = N'Còn hàng' THEN 1 ELSE 0 END as active, -- Chuyển trạng thái sang dạng 1/0
                'pet' as type 
            FROM ThuCung
        `);

        // 3. Gộp 2 danh sách lại và trả về
        const combined = [...pets.recordset, ...products.recordset];
        res.json(combined);

    } catch (err) { 
        res.status(500).json({ message: err.message }); 
    }
});

// --- API ADMIN: XÓA THÚ CƯNG (Soft Delete) ---
app.delete('/api/admin/pets/delete/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const pool = req.app.locals.db;
        // Cập nhật trạng thái thành 'Đã bán' hoặc 'Ẩn'
        await pool.request()
            .input('id', sql.Int, id)
            .query("UPDATE ThuCung SET TrangThai = N'Đã bán' WHERE MaThuCung = @id");
            
        res.json({ success: true, message: "Đã xóa (ẩn) thú cưng!" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/api/admin/coupons/create', async (req, res) => {
    // type: 'ALL', 'PET', 'PRODUCT'
    const { code, percent, expiry, type } = req.body; 
    try {
        await req.app.locals.db.request()
            .input('code', sql.VarChar, code)
            .input('pct', sql.Int, percent)
            .input('exp', sql.Date, expiry)
            .input('type', sql.VarChar, type || 'ALL') // Mặc định là ALL
            .query("INSERT INTO GiamGia (MaCode, PhanTramGiam, NgayHetHan, LoaiApDung, TrangThai) VALUES (@code, @pct, @exp, @type, 1)");
        res.json({ success: true, message: "Đã tạo Coupon!" });
    } catch (err) { res.status(500).send(err.message); }
});

app.get('/api/admin/orders', async (req, res) => {
    try {
        const result = await req.app.locals.db.request().query('SELECT * FROM DonHang ORDER BY NgayDat DESC');
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// ==================================================================
// API DUYỆT ĐƠN HÀNG & THÔNG BÁO CHO KHÁCH
// ==================================================================
app.post('/api/don-hang/duyet-don', async (req, res) => {
    const { maDonHang } = req.body;
    const pool = req.app.locals.db;

    try {
        // 1. Lấy thông tin khách hàng từ đơn hàng để biết gửi cho ai
        const orderInfo = await pool.request()
            .input('mdh', sql.Int, maDonHang)
            .query(`
                SELECT dh.SoDonHang, kh.MaTaiKhoan 
                FROM DonHang dh 
                JOIN KhachHang kh ON dh.MaKhachHang = kh.MaKhachHang 
                WHERE dh.MaDonHang = @mdh
            `);

        if (orderInfo.recordset.length === 0) {
            return res.status(404).json({ message: "Không tìm thấy đơn hàng!" });
        }

        const { SoDonHang, MaTaiKhoan } = orderInfo.recordset[0];

        // 2. Cập nhật trạng thái đơn hàng
        await pool.request()
            .input('mdh', sql.Int, maDonHang)
            .query("UPDATE DonHang SET TrangThai = N'DaDuyet' WHERE MaDonHang = @mdh");

        // 3. Tạo thông báo lưu vào Database
        const tieuDe = "✅ Đơn hàng đã được duyệt";
        const noiDung = `Đơn hàng ${SoDonHang} của bạn đã được duyệt và đang chuẩn bị giao.`;
        
        await pool.request()
            .input('uid', sql.Int, MaTaiKhoan)
            .input('tieude', sql.NVarChar, tieuDe)
            .input('noidung', sql.NVarChar, noiDung)
            .query("INSERT INTO Notifications (MaNguoiDung, TieuDe, NoiDung, LoaiThongBao, NgayTao) VALUES (@uid, @tieude, @noidung, 'order_approved', GETDATE())");

        // 4. Bắn Socket Realtime tới khách hàng
        const io = req.app.get('socketio');
        if (io) {
            // Gửi riêng cho khách hàng đó (thông qua Room user_ID)
            io.to(`user_${MaTaiKhoan}`).emit('new_notification', { 
                title: tieuDe, 
                message: noiDung 
            });
        }

        res.json({ success: true, message: "Đã duyệt đơn và thông báo cho khách!" });

    } catch (err) { 
        console.error(err);
        res.status(500).json({ message: err.message }); 
    }
});

app.get('/api/admin/bookings', async (req, res) => {
    try {
        const result = await req.app.locals.db.request().query(`
            SELECT lh.MaLichHen, kh.TenHienThi AS TenKhachHang, kh.SoDienThoai, dv.TenDichVu, lh.ThoiGianHen, lh.GhiChu, lh.TrangThai
            FROM LichHen lh JOIN KhachHang kh ON lh.MaKhachHang = kh.MaKhachHang
            JOIN DichVu dv ON lh.MaDichVu = dv.MaDichVu ORDER BY lh.ThoiGianHen DESC`);
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

app.put('/api/admin/bookings/confirm', async (req, res) => {
    const { maLichHen } = req.body;
    try {
        const pool = req.app.locals.db;
        const bookingRes = await pool.request().input('id', sql.BigInt, maLichHen).query(`SELECT kh.MaTaiKhoan, lh.ThoiGianHen FROM LichHen lh JOIN KhachHang kh ON lh.MaKhachHang = kh.MaKhachHang WHERE lh.MaLichHen = @id`);
        const maTaiKhoanKhach = bookingRes.recordset[0].MaTaiKhoan;

        await pool.request().input('id', sql.BigInt, maLichHen).query("UPDATE LichHen SET TrangThai = N'DaDuyet' WHERE MaLichHen = @id");
        
        // Gửi Notification vào DB & Socket
        await pool.request().input('uid', sql.Int, maTaiKhoanKhach).input('tieude', sql.NVarChar, '✅ Lịch Spa').input('noidung', sql.NVarChar, 'Lịch hẹn của bạn đã được duyệt.')
            .query("INSERT INTO Notifications (MaNguoiDung, TieuDe, NoiDung, LoaiThongBao, NgayTao) VALUES (@uid, @tieude, @noidung, 'booking', GETDATE())");
        
        io.to(`user_${maTaiKhoanKhach}`).emit('new_notification', { title: '✅ Lịch Spa', message: 'Lịch hẹn của bạn đã được duyệt.' });
        res.json({ success: true, message: "Đã duyệt lịch!" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

app.get('/api/don-hang/thong-bao/:maTaiKhoan', async (req, res) => {
    try {
        const result = await req.app.locals.db.request().input('mtk', sql.Int, req.params.maTaiKhoan).query("SELECT * FROM Notifications WHERE MaNguoiDung = @mtk ORDER BY NgayTao DESC");
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

app.put('/api/don-hang/thong-bao/da-xem/:id', async (req, res) => {
    try {
        await req.app.locals.db.request().input('id', sql.Int, req.params.id).query("UPDATE Notifications SET DaXem = 1 WHERE MaThongBao = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ message: err.message }); }
});
// ==================================================================
// API THỐNG KÊ DOANH THU TOÀN DIỆN (ĐƠN HÀNG + DỊCH VỤ)
// ==================================================================
app.get('/api/admin/stats', async (req, res) => {
    try {
        const { type, date } = req.query; 
        const pool = req.app.locals.db;
        const request = pool.request(); 

        let filterDonHang = "";
        let filterLichHen = ""; 

        // 1. Xây dựng bộ lọc thời gian
        if (type === 'custom' && date) {
            request.input('selectedDate', sql.VarChar, date); 
            filterDonHang = "AND CAST(NgayDat AS DATE) = @selectedDate";
            filterLichHen = "AND CAST(lh.ThoiGianHen AS DATE) = @selectedDate";
        } 
        else if (type === 'month') {
            filterDonHang = "AND MONTH(NgayDat) = MONTH(GETDATE()) AND YEAR(NgayDat) = YEAR(GETDATE())";
            filterLichHen = "AND MONTH(lh.ThoiGianHen) = MONTH(GETDATE()) AND YEAR(lh.ThoiGianHen) = YEAR(GETDATE())";
        } 
        else if (type === 'year') {
            filterDonHang = "AND YEAR(NgayDat) = YEAR(GETDATE())";
            filterLichHen = "AND YEAR(lh.ThoiGianHen) = YEAR(GETDATE())";
        } 
        else { // Mặc định: Hôm nay
            filterDonHang = "AND CAST(NgayDat AS DATE) = CAST(GETDATE() AS DATE)";
            filterLichHen = "AND CAST(lh.ThoiGianHen AS DATE) = CAST(GETDATE() AS DATE)";
        }

        // 2. Truy vấn dữ liệu

        // A. Đếm số lượng
        const countOrder = await request.query(`SELECT COUNT(*) AS Count FROM DonHang WHERE TrangThai != 'DaHuy' ${filterDonHang}`);
        
        // Lưu ý: filterLichHen dùng alias 'lh' nên câu query phải đặt alias LichHen AS lh
        const countBooking = await request.query(`SELECT COUNT(*) AS Count FROM LichHen lh WHERE lh.TrangThai != 'DaHuy' ${filterLichHen}`);

        // B. Tính Tiền Đơn Hàng (Bán sản phẩm)
        const revenueOrderRes = await request.query(`
            SELECT ISNULL(SUM(TongTien), 0) AS Total 
            FROM DonHang 
            WHERE TrangThai != 'DaHuy' ${filterDonHang}
        `);
        const revenueOrder = revenueOrderRes.recordset[0].Total;

        // C. Tính Tiền Dịch Vụ (Spa, Grooming...)
        // JOIN bảng LichHen với DichVu để lấy giá tiền (GiaDichVu)
        const revenueServiceRes = await request.query(`
            SELECT ISNULL(SUM(dv.GiaDichVu), 0) AS Total
            FROM LichHen lh
            JOIN DichVu dv ON lh.MaDichVu = dv.MaDichVu
            WHERE lh.TrangThai != 'DaHuy' ${filterLichHen}
        `);
        const revenueService = revenueServiceRes.recordset[0].Total;

        // 3. Tổng hợp doanh thu
        const totalRevenue = revenueOrder + revenueService;

        res.json({
            orders: countOrder.recordset[0].Count,
            bookings: countBooking.recordset[0].Count,
            revenue: totalRevenue,       // Tổng doanh thu (Hàng + Dịch vụ)
            revenueFromOrder: revenueOrder,
            revenueFromService: revenueService 
        });

    } catch (err) { 
        console.error(err);
        res.status(500).json({ message: err.message }); 
    }
});

function calculateAge(dob) {
    if (!dob) return "Chưa rõ"; // Phòng trường hợp NULL
    
    const birthDate = new Date(dob);
    const today = new Date();
    
    let years = today.getFullYear() - birthDate.getFullYear();
    let months = today.getMonth() - birthDate.getMonth();

    // Điều chỉnh nếu tháng hiện tại nhỏ hơn tháng sinh (chưa tới sinh nhật)
    if (months < 0 || (months === 0 && today.getDate() < birthDate.getDate())) {
        years--;
        months += 12;
    }

    // Logic hiển thị chuỗi
    if (years > 0) {
        // Ví dụ: 1 tuổi 2 tháng
        return `${years} tuổi${months > 0 ? ` ${months} tháng` : ''}`;
    } else {
        // Dưới 1 tuổi, chỉ hiện tháng
        // Nếu nhỏ hơn 1 tháng thì tính là "Mới sinh" hoặc tính theo ngày
        if (months === 0) return "Mới sinh"; 
        return `${months} tháng tuổi`;
    }
}
// --- API LẤY DANH SÁCH THÚ CƯNG  ---
app.get('/api/pets', async (req, res) => {
    try {
        const pool = req.app.locals.db;

        // --- SỬA DÒNG NÀY: Thêm GhiChu vào câu SELECT ---
        const result = await pool.request().query(`
            SELECT
                MaThuCung, TenThuCung, Loai, Giong, GioiTinh,
                NgaySinh, GiaBan, HinhAnh, TrangThai, GhiChu
            FROM dbo.ThuCung
            WHERE MaKhachHang IS NULL
            AND TrangThai = N'Còn hàng'
            ORDER BY NgayTao DESC
        `);
        // ------------------------------------------------

        // Map dữ liệu và tính tuổi
        const petsList = result.recordset.map(pet => {
            return {
                id: pet.MaThuCung,
                name: pet.TenThuCung,
                type: pet.Loai,
                breed: pet.Giong,
                gender: pet.GioiTinh,
                price: pet.GiaBan,
                image: pet.HinhAnh,
                dob: pet.NgaySinh,
                ageDisplay: calculateAge(pet.NgaySinh),
                description: pet.GhiChu
                
            };
        });

        res.json({ success: true, count: petsList.length, data: petsList });

    } catch (error) {
        console.error("Lỗi lấy danh sách thú cưng:", error);
        res.status(500).json({ success: false, message: 'Lỗi server' });
    }
});
// --- API ADMIN: THÊM THÚ CƯNG ---
app.post('/api/admin/pets/add', async (req, res) => {
    // Nhận các dữ liệu từ Admin gửi lên
    const { ten, loai, giong, gioiTinh, ngaySinh, gia, hinhAnh, moTa } = req.body;

    try {
        const pool = req.app.locals.db; // Lấy kết nối DB
        
        // Thực hiện Insert vào bảng ThuCung
        await pool.request()
            .input('ten', sql.NVarChar, ten)
            .input('loai', sql.NVarChar, loai)      // VD: Chó, Mèo
            .input('giong', sql.NVarChar, giong)    // VD: Corgi, Poodle
            .input('gt', sql.NVarChar, gioiTinh)    // Đực/Cái
            .input('dob', sql.Date, ngaySinh)       // Quan trọng để tính tuổi
            .input('gia', sql.Decimal(18, 0), gia)
            .input('img', sql.NVarChar, hinhAnh)
            .input('note', sql.NVarChar, moTa)      // Lưu mô tả vào cột GhiChu
            .query(`
                INSERT INTO ThuCung (TenThuCung, Loai, Giong, GioiTinh, NgaySinh, GiaBan, HinhAnh, GhiChu, TrangThai, NgayTao)
                VALUES (@ten, @loai, @giong, @gt, @dob, @gia, @img, @note, N'Còn hàng', GETDATE())
            `);

        res.json({ success: true, message: "Đã thêm thú cưng thành công!" });

    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: err.message });
    }
});
// --- API TÌM KIẾM ĐA NĂNG (SẢN PHẨM + THÚ CƯNG) ---
app.get('/api/search', async (req, res) => {
    const { keyword } = req.query; // Lấy từ khóa ?keyword=abc

    if (!keyword) return res.json([]);

    try {
        const pool = req.app.locals.db;

        // 1. Tìm trong bảng Sản Phẩm (Tìm theo Tên hoặc SKU)
        const products = await pool.request()
            .input('kw', sql.NVarChar, `%${keyword}%`) // %keyword% để tìm gần đúng
            .query(`
                SELECT MaSanPham as id, TenSanPham as name, GiaBan as price, HinhAnh as image, 'product' as type 
                FROM SanPham 
                WHERE (TenSanPham LIKE @kw OR MaSKU LIKE @kw) AND KichHoat = 1
            `);

        // 2. Tìm trong bảng Thú Cưng (Tìm theo Tên hoặc Giống)
        const pets = await pool.request()
            .input('kw', sql.NVarChar, `%${keyword}%`)
            .query(`
                SELECT MaThuCung as id, TenThuCung as name, GiaBan as price, HinhAnh as image, 'pet' as type 
                FROM ThuCung 
                WHERE (TenThuCung LIKE @kw OR Giong LIKE @kw) 
                AND MaKhachHang IS NULL AND TrangThai = N'Còn hàng'
            `);

        // 3. Gộp 2 mảng lại
        const results = [...products.recordset, ...pets.recordset];

        res.json({ success: true, data: results });

    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Lỗi tìm kiếm' });
    }
});
// ==================================================================
// API QUẢN LÝ NHÂN VIÊN (ADMIN)
// ==================================================================

// 1. Lấy danh sách nhân viên
app.get('/api/admin/staff', async (req, res) => {
    try {
        const pool = req.app.locals.db;
        const result = await pool.request()
            .query("SELECT MaTaiKhoan, HoTen, TenDangNhap, SoDienThoai, TrangThai FROM TaiKhoan WHERE VaiTro = 'nhanvien'");
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// 2. Thêm nhân viên mới
app.post('/api/admin/staff', async (req, res) => {
    const { hoTen, tenDangNhap, matKhau, sdt } = req.body;
    try {
        const pool = req.app.locals.db;
        
        // Kiểm tra trùng tên đăng nhập
        const check = await pool.request().input('user', sql.NVarChar, tenDangNhap).query("SELECT Top 1 1 FROM TaiKhoan WHERE TenDangNhap = @user");
        if(check.recordset.length > 0) return res.status(400).json({ success: false, message: "Tên đăng nhập đã tồn tại!" });

        await pool.request()
            .input('user', sql.NVarChar, tenDangNhap)
            .input('pass', sql.NVarChar, matKhau) // Lưu ý: Thực tế nên mã hóa password
            .input('name', sql.NVarChar, hoTen)
            .input('phone', sql.VarChar, sdt)
            .query(`
                INSERT INTO TaiKhoan (TenDangNhap, MatKhauMaHoa, HoTen, SoDienThoai, VaiTro, TrangThai, NgayTao)
                VALUES (@user, @pass, @name, @phone, 'nhanvien', 1, GETDATE())
            `);
            
        res.json({ success: true, message: "Thêm nhân viên thành công!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// 3. Sửa nhân viên
app.put('/api/admin/staff', async (req, res) => {
    const { id, hoTen, sdt, matKhau, trangThai } = req.body;
    try {
        const pool = req.app.locals.db;
        const request = pool.request()
            .input('id', sql.Int, id)
            .input('name', sql.NVarChar, hoTen)
            .input('phone', sql.VarChar, sdt)
            .input('status', sql.Bit, trangThai);

        let query = "UPDATE TaiKhoan SET HoTen = @name, SoDienThoai = @phone, TrangThai = @status";
        
        // Nếu có nhập mật khẩu mới thì cập nhật, không thì giữ nguyên
        if (matKhau && matKhau.trim() !== "") {
            request.input('pass', sql.NVarChar, matKhau);
            query += ", MatKhauMaHoa = @pass";
        }
        
        query += " WHERE MaTaiKhoan = @id";
        
        await request.query(query);
        res.json({ success: true, message: "Cập nhật nhân viên thành công!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// 4. Xóa nhân viên (Khóa tài khoản)
app.delete('/api/admin/staff/:id', async (req, res) => {
    try {
        // Chúng ta không nên xóa hẳn (DELETE) để giữ lịch sử đơn hàng
        // Thay vào đó cập nhật TrangThai = 0 (Khóa)
        await req.app.locals.db.request()
            .input('id', sql.Int, req.params.id)
            .query("UPDATE TaiKhoan SET TrangThai = 0 WHERE MaTaiKhoan = @id");
            
        res.json({ success: true, message: "Đã khóa tài khoản nhân viên!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});
// ==================================================================
// API ĐÁNH GIÁ & PHẢN HỒI
// ==================================================================

// --- API GỬI ĐÁNH GIÁ (Phiên bản chuẩn ---
app.post('/api/reviews', async (req, res) => {
    console.log("👉 Đang xử lý đánh giá:", req.body);
    const { maKhachHang, maMuc, loai, soSao, binhLuan } = req.body; 

    if (!maKhachHang || !maMuc || !soSao) {
        return res.status(400).json({ success: false, message: "Thiếu thông tin gửi đi!" });
    }

    try {
        const pool = req.app.locals.db;
        let realMaKH = null;

        // 1. Tìm hoặc Tạo hồ sơ khách hàng
        const khCheck = await pool.request().input('mtk', sql.Int, maKhachHang).query("SELECT MaKhachHang FROM KhachHang WHERE MaTaiKhoan = @mtk");
        
        if (khCheck.recordset.length > 0) {
            realMaKH = khCheck.recordset[0].MaKhachHang;
        } else {
            const randomPhone = '09' + Math.floor(10000000 + Math.random() * 90000000);
            await pool.request()
                .input('mtk', sql.Int, maKhachHang)
                .input('ten', sql.NVarChar, 'Khách hàng ẩn danh')
                .input('sdt', sql.VarChar, randomPhone)
                .query("INSERT INTO KhachHang (MaTaiKhoan, HoTen, SoDienThoai) VALUES (@mtk, @ten, @sdt)");
            
            const retry = await pool.request().input('mtk', sql.Int, maKhachHang).query("SELECT MaKhachHang FROM KhachHang WHERE MaTaiKhoan = @mtk");
            realMaKH = retry.recordset[0].MaKhachHang;
        }

        // 2. Xác định cột lưu trữ (Quan trọng)
        let cotId = 'MaSanPham';
        if (loai === 'pet') cotId = 'MaThuCung';
        if (loai === 'service') cotId = 'MaDichVu';

        // 3. Lưu đánh giá
        const query = `INSERT INTO DanhGia (MaKhachHang, SoSao, BinhLuan, ${cotId}) VALUES (@mkh, @sao, @bl, @id)`;
        
        await pool.request()
            .input('mkh', sql.Int, realMaKH)
            .input('sao', sql.Int, soSao)
            .input('bl', sql.NVarChar, binhLuan)
            .input('id', sql.Int, maMuc)
            .query(query);

        res.json({ success: true, message: "Đánh giá thành công!" });

    } catch (err) { 
        console.error("🔥 LỖI SQL:", err.message);
        // Bắt lỗi thiếu cột trong DB
        if (err.message.includes("Invalid column name")) {
            return res.status(500).json({ success: false, message: "Lỗi DB: Thiếu cột " + (loai === 'pet' ? 'MaThuCung' : 'MaSanPham') });
        }
        res.status(500).json({ success: false, message: err.message }); 
    }
});

// 2. Lấy danh sách đánh giá của 1 Sản phẩm/Dịch vụ (Public)
app.get('/api/reviews/:loai/:id', async (req, res) => {
    const { loai, id } = req.params;
    try {
        const pool = req.app.locals.db;
        
        // Xác định cột cần tìm dựa trên loại
        let col = 'MaSanPham'; // Mặc định
        if (loai === 'service') col = 'MaDichVu';
        if (loai === 'pet') col = 'MaThuCung'; 

        // Lấy list review
        const list = await pool.request()
            .input('id', sql.Int, id)
            .query(`
                SELECT d.*, k.TenHienThi 
                FROM DanhGia d 
                JOIN KhachHang k ON d.MaKhachHang = k.MaKhachHang 
                WHERE d.${col} = @id AND d.TrangThai = 1 
                ORDER BY d.NgayTao DESC
            `);
            
        // Tính trung bình
        const avg = await pool.request()
            .input('id', sql.Int, id)
            .query(`SELECT AVG(CAST(SoSao AS FLOAT)) as TrungBinh, COUNT(*) as TongSo FROM DanhGia WHERE ${col} = @id AND TrangThai = 1`);

        res.json({ 
            reviews: list.recordset, 
            rating: avg.recordset[0] || { TrungBinh: 0, TongSo: 0 } 
        });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// 3. ADMIN: Lấy tất cả đánh giá để quản lý
app.get('/api/admin/reviews', async (req, res) => {
    try {
        const pool = req.app.locals.db;
        const result = await pool.request().query(`
            SELECT d.*, k.TenHienThi, 
                   ISNULL(sp.TenSanPham, dv.TenDichVu) as TenMuc,
                   CASE WHEN sp.MaSanPham IS NOT NULL THEN 'Sản phẩm' ELSE 'Dịch vụ' END as Loai
            FROM DanhGia d
            JOIN KhachHang k ON d.MaKhachHang = k.MaKhachHang
            LEFT JOIN SanPham sp ON d.MaSanPham = sp.MaSanPham
            LEFT JOIN DichVu dv ON d.MaDichVu = dv.MaDichVu
            ORDER BY d.NgayTao DESC
        `);
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// 4. ADMIN: Phản hồi đánh giá
app.put('/api/admin/reviews/reply', async (req, res) => {
    const { id, phanHoi } = req.body;
    try {
        await req.app.locals.db.request()
            .input('id', sql.Int, id)
            .input('rep', sql.NVarChar, phanHoi)
            .query("UPDATE DanhGia SET PhanHoi = @rep WHERE MaDanhGia = @id");
        res.json({ success: true, message: "Đã gửi phản hồi!" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// 5. ADMIN: Xóa/Ẩn đánh giá
app.delete('/api/admin/reviews/:id', async (req, res) => {
    try {
        await req.app.locals.db.request()
            .input('id', sql.Int, req.params.id)
            .query("UPDATE DanhGia SET TrangThai = 0 WHERE MaDanhGia = @id"); // Xóa mềm
        res.json({ success: true, message: "Đã ẩn đánh giá!" });
    } catch (err) { res.status(500).json({ message: err.message }); }
});
// ==================================================================
// API CÁ NHÂN
// ==================================================================

// 1. Cập nhật thông tin cá nhân
app.put('/api/user/profile', async (req, res) => {
    const { maTaiKhoan, hoTen, sdt, email, diaChi } = req.body;
    try {
        const pool = req.app.locals.db;

        // --- BỔ SUNG: KIỂM TRA QUYỀN ---
        const roleCheck = await pool.request().input('id', sql.Int, maTaiKhoan).query("SELECT VaiTro FROM TaiKhoan WHERE MaTaiKhoan = @id");
        if (roleCheck.recordset.length > 0 && roleCheck.recordset[0].VaiTro === 'nhanvien') {
            return res.status(403).json({ success: false, message: "Nhân viên không được phép tự sửa hồ sơ. Vui lòng liên hệ Admin!" });
        }
        // --------------------------------

        // Cập nhật bảng TaiKhoan
        await pool.request()
            .input('id', sql.Int, maTaiKhoan)
            .input('ten', sql.NVarChar, hoTen)
            .input('sdt', sql.VarChar, sdt)
            .input('email', sql.NVarChar, email)
            .query("UPDATE TaiKhoan SET HoTen = @ten, SoDienThoai = @sdt, Email = @email WHERE MaTaiKhoan = @id");

        // Cập nhật bảng KhachHang (Nếu là khách hàng)
        await pool.request()
            .input('id', sql.Int, maTaiKhoan)
            .input('ten', sql.NVarChar, hoTen)
            .input('sdt', sql.VarChar, sdt)
            .input('email', sql.NVarChar, email)
            .input('dc', sql.NVarChar, diaChi)
            .query("UPDATE KhachHang SET TenHienThi = @ten, SoDienThoai = @sdt, Email = @email, DiaChi = @dc WHERE MaTaiKhoan = @id");

        // Trả về thông tin mới
        const updatedUser = await pool.request().input('id', sql.Int, maTaiKhoan).query("SELECT * FROM TaiKhoan WHERE MaTaiKhoan = @id");
        res.json({ success: true, message: "Cập nhật hồ sơ thành công!", user: updatedUser.recordset[0] });

    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// 2. Đổi mật khẩu
app.put('/api/user/change-password', async (req, res) => {
    const { maTaiKhoan, matKhauCu, matKhauMoi } = req.body;
    try {
        const pool = req.app.locals.db;

        // --- BỔ SUNG: KIỂM TRA QUYỀN ---
        const roleCheck = await pool.request().input('id', sql.Int, maTaiKhoan).query("SELECT VaiTro FROM TaiKhoan WHERE MaTaiKhoan = @id");
        if (roleCheck.recordset.length > 0 && roleCheck.recordset[0].VaiTro === 'nhanvien') {
            return res.status(403).json({ success: false, message: "Nhân viên không được phép đổi mật khẩu. Vui lòng liên hệ Admin!" });
        }
        // --------------------------------

        const check = await pool.request()
            .input('id', sql.Int, maTaiKhoan)
            .input('pass', sql.NVarChar, matKhauCu)
            .query("SELECT * FROM TaiKhoan WHERE MaTaiKhoan = @id AND MatKhauMaHoa = @pass");

        if (check.recordset.length === 0) return res.status(400).json({ success: false, message: "Mật khẩu cũ không đúng!" });

        await pool.request().input('id', sql.Int, maTaiKhoan).input('newPass', sql.NVarChar, matKhauMoi).query("UPDATE TaiKhoan SET MatKhauMaHoa = @newPass WHERE MaTaiKhoan = @id");
        res.json({ success: true, message: "Đổi mật khẩu thành công!" });

    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});
// ==================================================================
// HỆ THỐNG CHAT REALTIME (SOCKET.IO + API)
// ==================================================================

// 1. Cấu hình Socket cho Chat
io.on('connection', (socket) => {
    // Khi người dùng (Khách hoặc Admin) vào, họ sẽ join vào room của chính họ
    // Ví dụ: user_1, user_99
    socket.on('join_chat_room', (userId) => {
        socket.join(`chat_user_${userId}`);
    });

    // Khi Khách hàng gửi tin nhắn
    socket.on('client_send_message', async (data) => {
        // data: { senderId, content }
        try {
            const pool = app.locals.db;
            // Lưu vào DB (MaCuocTroChuyen chính là senderId của khách)
            await pool.request()
                .input('gui', sql.Int, data.senderId)
                .input('room', sql.Int, data.senderId) 
                .input('nd', sql.NVarChar, data.content)
                .query("INSERT INTO TinNhan (MaNguoiGui, MaCuocTroChuyen, NoiDung, ThoiGian) VALUES (@gui, @room, @nd, GETDATE())");
            
            // Gửi lại cho chính khách hàng (để hiện lên màn hình họ)
            io.to(`chat_user_${data.senderId}`).emit('receive_message', {
                senderId: data.senderId,
                content: data.content,
                time: new Date()
            });

            // Gửi thông báo cho TOÀN BỘ Admin/Nhân viên
            io.emit('staff_new_message', {
                senderId: data.senderId,
                content: data.content
            });

        } catch (e) { console.error(e); }
    });

    // Khi Admin/Nhân viên trả lời
    socket.on('staff_send_message', async (data) => {
        // data: { senderId, targetCustomerId, content }
        try {
            const pool = app.locals.db;
            // Lưu vào DB (MaCuocTroChuyen là targetCustomerId)
            await pool.request()
                .input('gui', sql.Int, data.senderId)
                .input('room', sql.Int, data.targetCustomerId)
                .input('nd', sql.NVarChar, data.content)
                .query("INSERT INTO TinNhan (MaNguoiGui, MaCuocTroChuyen, NoiDung, ThoiGian) VALUES (@gui, @room, @nd, GETDATE())");

            // Gửi tin nhắn đến room của Khách hàng đó
            io.to(`chat_user_${data.targetCustomerId}`).emit('receive_message', {
                senderId: data.senderId, // ID của Admin
                content: data.content,
                time: new Date(),
                isAdmin: true // Đánh dấu đây là tin nhắn từ Shop
            });

        } catch (e) { console.error(e); }
    });
});

// 2. API Lấy lịch sử chat (Dùng cho cả 2 bên)
app.get('/api/chat/history/:customerId', async (req, res) => {
    try {
        const result = await req.app.locals.db.request()
            .input('cid', sql.Int, req.params.customerId)
            .query(`
                SELECT tn.*, tk.HoTen, tk.VaiTro 
                FROM TinNhan tn
                JOIN TaiKhoan tk ON tn.MaNguoiGui = tk.MaTaiKhoan
                WHERE MaCuocTroChuyen = @cid
                ORDER BY ThoiGian ASC
            `);
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// 3. API Lấy danh sách khách hàng đã nhắn tin (Cho Admin)
app.get('/api/admin/chat/conversations', async (req, res) => {
    try {
        // Lấy danh sách những khách hàng từng có tin nhắn
        const result = await req.app.locals.db.request().query(`
            SELECT DISTINCT tk.MaTaiKhoan, tk.HoTen, kh.SoDienThoai,
            (SELECT TOP 1 NoiDung FROM TinNhan WHERE MaCuocTroChuyen = tk.MaTaiKhoan ORDER BY ThoiGian DESC) as LastMsg,
            (SELECT TOP 1 ThoiGian FROM TinNhan WHERE MaCuocTroChuyen = tk.MaTaiKhoan ORDER BY ThoiGian DESC) as LastTime
            FROM TinNhan tn
            JOIN TaiKhoan tk ON tn.MaCuocTroChuyen = tk.MaTaiKhoan
            LEFT JOIN KhachHang kh ON tk.MaTaiKhoan = kh.MaTaiKhoan
            ORDER BY LastTime DESC
        `);
        res.json(result.recordset);
    } catch (err) { res.status(500).json({ message: err.message }); }
});
// --- API ADMIN: TÌM KIẾM KHÁCH HÀNG & LỊCH SỬ (SĐT hoặc Tên) ---
app.get('/api/admin/search-customer', async (req, res) => {
    const { keyword } = req.query;
    if (!keyword) return res.json({ success: false, message: "Nhập từ khóa!" });

    try {
        const pool = req.app.locals.db;

        // 1. Tìm thông tin khách hàng (Theo SĐT hoặc Tên)
        const userRes = await pool.request()
            .input('kw', sql.NVarChar, `%${keyword}%`)
            .query(`
                SELECT TOP 5 * FROM KhachHang 
                WHERE SoDienThoai LIKE @kw OR TenHienThi LIKE @kw
            `);

        if (userRes.recordset.length === 0) {
            return res.json({ success: true, data: [] });
        }

        // 2. Với mỗi khách tìm được, lấy thêm Lịch sử Đơn & Lịch Spa
        const customers = userRes.recordset;
        
        // Dùng Promise.all để chạy vòng lặp bất đồng bộ lấy dữ liệu con
        const fullData = await Promise.all(customers.map(async (cus) => {
            // Lấy 5 đơn hàng gần nhất
            const orders = await pool.request()
                .input('mkh', sql.Int, cus.MaKhachHang)
                .query("SELECT TOP 5 * FROM DonHang WHERE MaKhachHang = @mkh ORDER BY NgayDat DESC");
            
            // Lấy 5 lịch hẹn gần nhất
            const bookings = await pool.request()
                .input('mkh', sql.Int, cus.MaKhachHang)
                .query(`
                    SELECT TOP 5 lh.*, dv.TenDichVu 
                    FROM LichHen lh 
                    JOIN DichVu dv ON lh.MaDichVu = dv.MaDichVu 
                    WHERE lh.MaKhachHang = @mkh ORDER BY lh.ThoiGianHen DESC
                `);

            return {
                info: cus,
                orders: orders.recordset,
                bookings: bookings.recordset
            };
        }));

        res.json({ success: true, data: fullData });

    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: "Lỗi Server" });
    }
});