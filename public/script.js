// ==================================================================
// 1. CẤU HÌNH CHUNG & SOCKET.IO
// ==================================================================
const API_URL = 'http://localhost:3000'; 
let currentUser = JSON.parse(localStorage.getItem('currentUser')) || null;

const socket = io(API_URL);
// Định dạng tiền
function formatCurrency(amount) {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}
if (currentUser && currentUser.MaTaiKhoan) {
    console.log("🔌 Đang kết nối socket với ID:", currentUser.MaTaiKhoan);
    socket.emit('join_room', currentUser.MaTaiKhoan);
}

socket.on('new_notification', (data) => {
    console.log("🔔 Có thông báo mới:", data);
    alert(`🔔 ${data.title}\n${data.message}`);
    loadNotifications();
    
    const activeView = document.querySelector('.view-section:not(.hidden)')?.id;
    if (activeView === 'view-orders') fetchOrders();
    if (activeView === 'view-bookings') renderBookings();
    if (activeView === 'view-history') loadHistoryView();
});

// ==================================================================
// 2. QUẢN LÝ THÔNG BÁO
// ==================================================================
async function loadNotifications() {
    if (!currentUser) return;
    try {
        const res = await fetch(`${API_URL}/api/don-hang/thong-bao/${currentUser.MaTaiKhoan}`);
        if (!res.ok) throw new Error("Lỗi mạng");
        
        const data = await res.json();
        
        // Kiểm tra kỹ dữ liệu trước khi render
        if (Array.isArray(data)) {
            renderNotifications(data);
        } else {
            renderNotifications([]); // Nếu lỗi thì render mảng rỗng
        }
    } catch (err) { 
        console.error("Không tải được thông báo:", err);
    }
}

function renderNotifications(notis) {
    const list = document.getElementById('noti-list');
    const badge = document.getElementById('noti-badge');
    if (!list || !badge) return;

    list.innerHTML = ''; 
    const unreadCount = notis.filter(n => !n.DaXem).length;

    if (unreadCount > 0) {
        badge.style.display = 'flex';
        badge.innerText = unreadCount;
        badge.classList.remove('hidden');
    } else {
        badge.style.display = 'none';
    }

    if (notis.length === 0) {
        list.innerHTML = '<li class="p-4 text-center text-gray-400 text-xs italic">Chưa có thông báo nào</li>';
        return;
    }

    notis.forEach(n => {
        const li = document.createElement('li');
        li.className = `p-3 border-b hover:bg-gray-50 cursor-pointer transition ${!n.DaXem ? 'bg-blue-50' : ''}`;
        li.innerHTML = `
            <div class="text-[10px] text-gray-400 mb-1">${new Date(n.NgayTao).toLocaleString()}</div>
            <div class="text-sm text-gray-700 ${!n.DaXem ? 'font-bold' : ''}">${n.NoiDung}</div>
        `;
        li.onclick = () => markAsRead(n.MaThongBao, li);
        list.appendChild(li);
    });
}

async function markAsRead(id, element) {
    try {
        await fetch(`${API_URL}/api/don-hang/thong-bao/da-xem/${id}`, { method: 'PUT' });
        loadNotifications(); 
    } catch (err) { console.error(err); }
}

function toggleNoti() {
    document.getElementById('noti-dropdown').classList.toggle('hidden');
}

// ==================================================================
// 3. ĐIỀU HƯỚNG & MENU
// ==================================================================
const roleMenus = {
    guest: [
        {id:'home', icon:'fa-house', text:'Trang chủ'}, 
        {id:'pets', icon:'fa-dog', text:'Thú cưng'}, 
        {id:'products', icon:'fa-bone', text:'Sản phẩm'}, 
        {id:'services', icon:'fa-spa', text:'Dịch vụ Spa'}
    ],
    khachhang: [
        {id:'home', icon:'fa-house', text:'Trang chủ'},
        {id:'pets', icon:'fa-dog', text:'Mua Thú cưng'}, 
        {id:'products', icon:'fa-bone', text:'Mua Sản phẩm'}, 
        {id:'services', icon:'fa-spa', text:'Đặt lịch Spa'}, 
        {id:'cart', icon:'fa-cart-shopping', text:'Giỏ hàng'},
        {id:'history', icon:'fa-list-ul', text:'Lịch sử của tôi'}
    ],
    nhanvien: [
        {id:'orders', icon:'fa-clipboard-list', text:'Xử lý Đơn hàng'}, 
        {id:'bookings', icon:'fa-calendar-days', text:'Quản lý Lịch hẹn'},
        {id:'admin-chat', icon:'fa-comments', text:'Chat với Khách'},
        {id:'reviews', icon:'fa-star', text:'Quản lý Đánh giá'}
    ],
    admin: [
        {id:'dashboard', icon:'fa-chart-line', text:'Thống kê'}, 
        {id:'orders', icon:'fa-box-open', text:'Quản lý Đơn hàng'},
        {id:'bookings', icon:'fa-calendar-check', text:'Quản lý Lịch hẹn'},
        {id:'manage-products', icon:'fa-list', text:'Quản lý Sản phẩm'},
        {id:'staff', icon:'fa-users', text:'Quản lý Nhân viên'}, 
        {id:'reviews', icon:'fa-star', text:'Quản lý Đánh giá'},
        {id:'add-coupon', icon:'fa-ticket', text:'Tạo Mã Giảm Giá'},
        {id:'add-product', icon:'fa-plus', text:'Thêm Sản phẩm'},
        {id:'admin-chat', icon:'fa-comments', text:'Chat với Khách'}
    ]
};

document.addEventListener('DOMContentLoaded', () => {
    updateUI();
    loadNotifications(); 
    setInterval(loadNotifications, 30000);

    let defaultView = 'home';
    if (currentUser) {
        const role = currentUser.VaiTro.trim().toLowerCase();
        if (role === 'admin') defaultView = 'dashboard';
        if (role === 'nhanvien') defaultView = 'bookings'; 
    }
    
    loadView(defaultView);
});
window.handleRegister = async function() {
    console.log("👉 Đang xử lý đăng ký...");

    // 1. Lấy dữ liệu CHÍNH XÁC theo ID (Tránh nhầm với form đăng nhập)
    const hoTen = document.getElementById('reg-name').value;
    const tenDangNhap = document.getElementById('reg-user').value;
    const sdt = document.getElementById('reg-phone').value;
    const email = document.getElementById('reg-email').value;
    const matKhau = document.getElementById('reg-pass').value;

    // Log ra để kiểm tra xem đã lấy được chưa
    console.log("Dữ liệu:", { hoTen, tenDangNhap, sdt, email, matKhau });

    // Kiểm tra dữ liệu
    if (!hoTen || !tenDangNhap || !matKhau || !sdt || !email) {
        alert("Vui lòng điền đầy đủ thông tin!");
        return;
    }

    // 2. Gửi dữ liệu về Server
    try {
        const response = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hoTen, tenDangNhap, sdt, email, matKhau })
        });

        const data = await response.json();

        if (data.success) {
            alert("✅ " + data.message);
            location.reload(); // Tải lại trang sau khi đăng ký xong
        } else {
            alert("❌ Lỗi: " + data.message);
        }
    } catch (error) {
        console.error(error);
        alert("Lỗi kết nối server!");
    }
};
async function loadView(viewId) {
    // 1. Ẩn tất cả các view
    document.querySelectorAll('.view-section').forEach(el => el.classList.add('hidden'));
    
    // 2. Reset trạng thái menu
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active', 'bg-indigo-50', 'text-indigo-600'));
    
    // 3. Active menu hiện tại
    const navItem = document.getElementById(`nav-${viewId}`);
    if(navItem) navItem.classList.add('active', 'bg-indigo-50', 'text-indigo-600');
    
    // 4. Đổi tiêu đề trang
    const titleEl = document.getElementById('page-title');
    if (titleEl && navItem) titleEl.innerText = navItem.innerText;

    // 5. Xử lý logic từng trang
    switch(viewId) {
        case 'home':
            document.getElementById('view-home').classList.remove('hidden');
            await renderProductList('home-products-grid', 4);
            break;
        case 'pets':
            document.getElementById('view-shop').classList.remove('hidden');
            const title = document.querySelector('#view-shop h2');
            if(title) title.innerText = "Danh sách Thú Cưng Đang Tìm Chủ"; 
            await renderPetList('shop-grid'); 
            break;
        case 'products':
            document.getElementById('view-shop').classList.remove('hidden');
            await renderProductList('shop-grid', null, 'not-pet'); 
            break;
        case 'services':
            document.getElementById('view-services').classList.remove('hidden');
            await renderServices();
            break;
        case 'cart':
            document.getElementById('view-cart').classList.remove('hidden');
            await renderCart();
            break;
        case 'history':
            await loadHistoryView();
            break;    
        case 'orders': 
            document.getElementById('view-orders').classList.remove('hidden');
            fetchOrders();
            break;
            
        case 'bookings': 
            const bookingView = document.getElementById('view-bookings');
            if (bookingView) {
                bookingView.classList.remove('hidden');
                renderBookings(); 
            } else {
                console.error("Lỗi: Chưa có thẻ <div id='view-bookings'> trong file HTML");
            }
            break;

        case 'dashboard':
            document.getElementById('view-dashboard').classList.remove('hidden');
            loadStats('day'); 
            break;
        case 'add-coupon':
            document.getElementById('view-add-coupon').classList.remove('hidden');
            break;
        case 'manage-products':
            document.getElementById('view-manage-products').classList.remove('hidden');
            renderAdminProducts(); 
            break;
        case 'staff':
            document.getElementById('view-staff').classList.remove('hidden');
            renderStaffList();
            break;
        case 'reviews':
            document.getElementById('view-reviews').classList.remove('hidden');
            loadAdminReviews();
            break;
        case 'admin-chat':
            document.getElementById('view-admin-chat').classList.remove('hidden');
            loadAdminConversations();
            break;
        default:
            const viewEl = document.getElementById(`view-${viewId}`);
            if(viewEl) viewEl.classList.remove('hidden');
    }
}

function updateUI() {
    let role = currentUser ? currentUser.VaiTro.trim().toLowerCase() : 'guest';
    const menuItems = roleMenus[role] || roleMenus['guest'];
    
    const menuContainer = document.getElementById('nav-menu');
    menuContainer.innerHTML = menuItems.map(item => `
        <div onclick="loadView('${item.id}')" class="nav-item cursor-pointer p-3 rounded-lg flex items-center gap-3 hover:bg-indigo-50 transition text-slate-600 font-medium" id="nav-${item.id}">
            <i class="fa-solid ${item.icon} w-6 text-center"></i> <span>${item.text}</span>
        </div>`).join('');

    const isLogged = !!currentUser;
    document.getElementById('guest-actions').classList.toggle('hidden', isLogged);
    document.getElementById('user-info').classList.toggle('hidden', !isLogged);
    document.getElementById('logout-btn').classList.toggle('hidden', !isLogged);

    if (isLogged) {
        document.getElementById('display-name').innerText = currentUser.HoTen;
        document.getElementById('display-role').innerText = role.toUpperCase();
        document.getElementById('user-avatar').src = `https://ui-avatars.com/api/?name=${currentUser.HoTen}&background=random`;
    }
    initChatSystem();
}
// --- HÀM TẠO MÃ GIẢM GIÁ ---
async function createCoupon() {
    const code = document.getElementById('new-coupon-code').value.trim().toUpperCase();
    const percent = document.getElementById('new-coupon-percent').value;
    const expiry = document.getElementById('new-coupon-date').value;
    const type = document.getElementById('new-coupon-type').value;

    if (!code || !percent || !expiry) return alert("Vui lòng nhập đủ thông tin!");

    try {
        const res = await fetch(`${API_URL}/api/admin/coupons/create`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, percent, expiry, type })
        });
        const data = await res.json();
        if (data.success) {
            alert("✅ Tạo mã giảm giá thành công!");
            // Reset form
            document.getElementById('new-coupon-code').value = '';
            document.getElementById('new-coupon-percent').value = '';
        } else {
            alert("Lỗi: " + (data.message || "Không thể tạo mã"));
        }
    } catch (e) { alert("Lỗi kết nối server!"); }
}
// ==================================================================
// 4. LỊCH SỬ CÁ NHÂN & HỦY ĐƠN
// ==================================================================
async function loadHistoryView() {
    document.getElementById('view-history').classList.remove('hidden');
    if (!currentUser) return;
    
    try {
        const resOrder = await fetch(`${API_URL}/api/don-hang/lich-su/${currentUser.MaTaiKhoan}`);
        const orders = await resOrder.json();
        renderOrderHistory(orders);

        const resBooking = await fetch(`${API_URL}/api/bookings/history/${currentUser.MaTaiKhoan}`);
        const bookings = await resBooking.json();
        renderBookingHistory(bookings);
    } catch (e) { console.error(e); }
}

function renderOrderHistory(orders) {
    const container = document.getElementById('order-history-list');
    if (!container) return;
    if (orders.length === 0) {
        container.innerHTML = '<p class="text-gray-400 italic text-center py-4">Chưa có đơn hàng nào.</p>';
        return;
    }
    container.innerHTML = orders.map(o => `
        <div class="p-4 border rounded-xl bg-white border-slate-100">
            <div class="flex justify-between mb-2">
                <span class="font-bold text-indigo-600">#${o.MaDonHang}</span>
                <span class="text-[10px] text-gray-400">${new Date(o.NgayDat).toLocaleString('vi-VN')}</span>
            </div>
            <div class="flex justify-between items-end">
                <div>
                    <div class="text-sm font-bold text-slate-700">Tổng: ${o.TongTien.toLocaleString()}đ</div>
                    <span class="text-[10px] px-2 py-1 rounded-full font-bold ${o.TrangThai === 'DaDuyet' ? 'bg-green-100 text-green-700' : (o.TrangThai === 'DaHuy' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700')}">
                        ${o.TrangThai}
                    </span>
                </div>
                ${o.TrangThai === 'ChoDuyet' ? `<button onclick="cancelOrder(${o.MaDonHang})" class="text-[10px] text-red-500 border border-red-200 px-2 py-1 rounded hover:bg-red-50">Hủy đơn</button>` : ''}
            </div>
        </div>
    `).join('');
}

function renderBookingHistory(bookings) {
    const container = document.getElementById('booking-history-list');
    if (!container) return;
    if (bookings.length === 0) {
        container.innerHTML = '<p class="text-gray-400 italic text-center py-4">Chưa có lịch hẹn nào.</p>';
        return;
    }
    container.innerHTML = bookings.map(b => `
        <div class="p-4 border rounded-xl bg-white border-slate-100">
            <div class="flex justify-between mb-1">
                <div class="font-bold text-slate-800 text-sm">${b.TenDichVu}</div>
                <span class="text-[10px] px-2 py-1 rounded-full font-bold ${b.TrangThai === 'DaDuyet' ? 'bg-green-100 text-green-700' : (b.TrangThai === 'DaHuy' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700')}">
                    ${b.TrangThai}
                </span>
            </div>
            <div class="text-[11px] text-indigo-500 mb-2">${new Date(b.ThoiGianHen).toLocaleString('vi-VN')}</div>
            ${b.TrangThai === 'ChoDuyet' ? `<button onclick="cancelBooking(${b.MaLichHen})" class="text-xs text-red-500 underline font-bold">Hủy lịch</button>` : ''}
        </div>
    `).join('');
}

async function cancelOrder(id) {
    if (!confirm("Hủy đơn hàng này?")) return;
    try {
        const res = await fetch(`${API_URL}/api/don-hang/huy-don`, {
            method: 'PUT', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ maDonHang: id, maTaiKhoan: currentUser.MaTaiKhoan })
        });
        const data = await res.json();
        alert(data.message);
        if (data.success) loadHistoryView();
    } catch (e) { alert("Lỗi kết nối!"); }
}

async function cancelBooking(id) {
    if (!confirm("Hủy lịch hẹn này?")) return;
    try {
        const res = await fetch(`${API_URL}/api/bookings/huy-lich`, {
            method: 'PUT', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ maLichHen: id, maTaiKhoan: currentUser.MaTaiKhoan })
        });
        const data = await res.json();
        alert(data.message);
        if (data.success) loadHistoryView();
    } catch (e) { alert("Lỗi kết nối!"); }
}

// ==================================================================
// 5. GIỎ HÀNG & MODAL THANH TOÁN (QR + COUPON)
// ==================================================================
let currentDiscount = 0;
let appliedCoupon = null;

async function renderCart() {
    if (!currentUser) return openModal('login');
    try {
        const res = await fetch(`${API_URL}/api/cart?userId=${currentUser.MaTaiKhoan}`);
        const cartItems = await res.json();
        const container = document.getElementById('cart-items-container');
        const totalEl = document.getElementById('cart-total');
        const btnCheckout = document.getElementById('btn-checkout');

        if (!container) return;
        if (cartItems.length === 0) {
            container.innerHTML = '<tr><td colspan="5" class="text-center py-8 text-gray-400">Giỏ hàng trống</td></tr>';
            if (totalEl) { totalEl.innerText = '0đ'; totalEl.dataset.value = 0; }
            if (btnCheckout) btnCheckout.style.display = 'none'; 
            return;
        }

        if (btnCheckout) {
            btnCheckout.style.display = 'block';
            btnCheckout.onclick = () => openPaymentModal(); 
        }

        let total = 0;
        container.innerHTML = cartItems.map(item => {
            total += item.ThanhTien;
            return `<tr class="border-b">
                <td class="py-4 flex items-center gap-3">
                    <img src="${item.HinhAnh}" class="w-12 h-12 object-cover rounded">
                    <span class="font-bold">${item.TenSanPham}</span>
                </td>
                <td class="py-4 text-center">${item.SoLuong}</td>
                <td class="py-4 text-right">${item.GiaBan.toLocaleString()}đ</td>
                <td class="py-4 text-right font-bold text-indigo-600">${item.ThanhTien.toLocaleString()}đ</td>
                <td class="py-4 text-center">
                    <button onclick="removeFromCart(${item.MaSanPham})" class="text-red-400"><i class="fa-solid fa-trash"></i></button>
                </td>
            </tr>`;
        }).join('');
        
        if (totalEl) {
            totalEl.innerText = total.toLocaleString() + 'đ';
            totalEl.dataset.value = total;
        }
    } catch (err) { console.error(err); }
}

function openPaymentModal() {
    const total = parseInt(document.getElementById('cart-total')?.dataset.value || 0);
    if (total <= 0) return alert("Không có sản phẩm!");
    
    document.getElementById('subtotal-val').innerText = total.toLocaleString() + 'đ';
    currentDiscount = 0;
    appliedCoupon = null;
    document.getElementById('coupon-msg').classList.add('hidden');
    document.getElementById('coupon-code').value = '';
    
    updateFinalTotal();
    
    document.getElementById('checkout-modal').classList.remove('hidden');
    document.getElementById('checkout-modal').classList.add('flex');

    document.querySelectorAll('input[name="pay-method"]').forEach(radio => {
        radio.addEventListener('change', handlePaymentMethodChange);
    });
    if (currentUser) {
        document.getElementById('ship-name').value = currentUser.HoTen || '';
        document.getElementById('ship-phone').value = currentUser.SoDienThoai || ''; // (Nếu currentUser có sđt)
    }
    handlePaymentMethodChange(); 
}

function handlePaymentMethodChange() {
    const payMethod = document.querySelector('input[name="pay-method"]:checked').value;
    const bankInfo = document.getElementById('bank-info');
    const finalTotal = parseInt(document.getElementById('final-total').innerText.replace(/\D/g,''));

    if (payMethod === 'BANK') {
        bankInfo.classList.remove('hidden');
        // Thay BIDV-8820416462 bằng mã ngân hàng và STK của bạn
        const qrUrl = `https://img.vietqr.io/image/BIDV-8820416462-compact.png?amount=${finalTotal}&addInfo=PETPRO%20${currentUser.MaTaiKhoan}`;
        document.getElementById('qr-code-img').src = qrUrl;
    } else {
        bankInfo.classList.add('hidden');
    }
}

async function applyCoupon() {
    const code = document.getElementById('coupon-code').value.trim();
    if(!code) return;
    try {
        const res = await fetch(`${API_URL}/api/coupons/check?code=${code}`);
        const data = await res.json();
        if(data.success) {
            currentDiscount = data.discount;
            appliedCoupon = code;
            document.getElementById('coupon-msg').innerHTML = `<span class="text-green-600">Áp dụng: -${data.discount}%</span>`;
            document.getElementById('coupon-msg').classList.remove('hidden');
            updateFinalTotal();
            handlePaymentMethodChange(); // Cập nhật lại QR theo giá mới
        } else { alert(data.message); }
    } catch (e) { alert("Lỗi kiểm tra mã!"); }
}

function updateFinalTotal() {
    const subtotal = parseInt(document.getElementById('subtotal-val').innerText.replace(/\D/g,''));
    const discountAmt = subtotal * (currentDiscount / 100);
    const final = subtotal - discountAmt;
    document.getElementById('discount-val').innerText = `-${discountAmt.toLocaleString()}đ`;
    document.getElementById('final-total').innerText = final.toLocaleString() + 'đ';
}

async function processFinalPayment() {
    const payMethod = document.querySelector('input[name="pay-method"]:checked').value;
    
    // --- LẤY DỮ LIỆU TỪ FORM MỚI ---
    const shipName = document.getElementById('ship-name').value.trim();
    const shipPhone = document.getElementById('ship-phone').value.trim();
    const shipAddress = document.getElementById('ship-address').value.trim();

    if (!shipName || !shipPhone || !shipAddress) {
        return alert("Vui lòng nhập đầy đủ thông tin giao hàng!");
    }
    // --------------------------------

    const btn = document.getElementById('btn-confirm-pay');
    btn.disabled = true; btn.innerText = "ĐANG XỬ LÝ...";

    try {
        const res = await fetch(`${API_URL}/api/don-hang/thanh-toan-va-tao-moi`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                maKhachHang: currentUser.MaTaiKhoan,
                couponCode: appliedCoupon,
                phuongThucTT: payMethod,
                ghiChu: "Web Order",
                // --- GỬI LÊN SERVER ---
                tenNguoiNhan: shipName,
                sdtNhan: shipPhone,
                diaChiGiao: shipAddress
            })
        });
        // ... (Phần xử lý response giữ nguyên như cũ)
        const data = await res.json();
        if (data.success) {
            alert("🎉 Đặt hàng thành công!");
            closeModal();
            document.getElementById('checkout-modal').classList.add('hidden');
            await renderCart();
            loadView('history');
        } else { alert("Lỗi: " + data.message); }
    } catch (e) { alert("Lỗi server!"); }
    finally { btn.disabled = false; btn.innerText = "HOÀN TẤT ĐẶT HÀNG"; }
}

// ==================================================================
// 6. CÁC HÀM TIỆN ÍCH KHÁC (Login, CRUD...)
// ==================================================================
function openModal(id) { 
    const modal = document.getElementById(id+'-modal');
    if(modal) modal.classList.remove('hidden'); 
}
function closeModal() { 
    document.querySelectorAll('.modal').forEach(el => el.classList.add('hidden')); 
    const checkout = document.getElementById('checkout-modal');
    if(checkout) checkout.classList.add('hidden');
}

async function handleLogin() {
    const user = document.getElementById('login-user').value;
    const pass = document.getElementById('login-pass').value;
    try {
        const res = await fetch(`${API_URL}/api/login`, {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ username: user, password: pass })
        });
        const data = await res.json();
        if(data.success) {
            localStorage.setItem('currentUser', JSON.stringify(data.user));
            location.reload();
        } else alert(data.message);
    } catch(err) { alert("Lỗi login"); }
}

// Cập nhật hàm addToCart
async function addToCart(maSP, type = 'product') { // Thêm tham số type, mặc định là product
    if (!currentUser) return openModal('login');
    try {
        await fetch(`${API_URL}/api/cart/add`, {
            method: 'POST', 
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ 
                maTaiKhoan: currentUser.MaTaiKhoan, 
                maSanPham: maSP, 
                soLuong: 1,
                type: type // Gửi type lên server
            })
        });
        alert(type === 'pet' ? "Đã thêm thú cưng vào giỏ!" : "Đã thêm sản phẩm vào giỏ!");
    } catch(err) { 
        console.error(err);
        alert("Lỗi kết nối!"); 
    }
}

async function removeFromCart(maSP) {
    if(!confirm("Xóa sản phẩm?")) return;
    try {
        const res = await fetch(`${API_URL}/api/cart/remove`, {
            method: 'DELETE', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ maTaiKhoan: currentUser.MaTaiKhoan, maSanPham: maSP })
        });
        const data = await res.json();
        if(data.success) renderCart();
    } catch(e) { alert("Lỗi!"); }
}

async function fetchOrders() {
    const container = document.getElementById('orders-list-container');
    if (!container) return;
    try {
        const res = await fetch(`${API_URL}/api/admin/orders`);
        const orders = await res.json();
        
        container.innerHTML = orders.map(o => {
            // --- 1. Xử lý Badge Trạng Thái ---
            let statusBadge = '';
            if(o.TrangThai === 'ChoDuyet') statusBadge = `<span class="bg-yellow-100 text-yellow-700 px-2 py-1 rounded text-xs font-bold">Chờ duyệt</span>`;
            else if(o.TrangThai === 'DaDuyet') statusBadge = `<span class="bg-blue-100 text-blue-700 px-2 py-1 rounded text-xs font-bold"><i class="fa-solid fa-truck-fast mr-1"></i>Đang giao</span>`;
            else if(o.TrangThai === 'HoanThanh') statusBadge = `<span class="bg-green-100 text-green-700 px-2 py-1 rounded text-xs font-bold"><i class="fa-solid fa-check-circle mr-1"></i>Hoàn thành</span>`;
            else if(o.TrangThai === 'DaHuy') statusBadge = `<span class="bg-red-100 text-red-700 px-2 py-1 rounded text-xs font-bold">Đã hủy</span>`;
            else statusBadge = `<span class="bg-gray-100 text-gray-600 px-2 py-1 rounded text-xs font-bold">${o.TrangThai}</span>`;

            // --- 2. Xử lý Badge Thanh Toán (Giữ nguyên cái cũ bạn vừa làm) ---
            let ptttBadge = o.PhuongThucTT === 'BANK' 
                ? `<span class="text-indigo-600 font-bold text-xs"><i class="fa-solid fa-building-columns mr-1"></i>Chuyển khoản</span>`
                : `<span class="text-gray-600 font-bold text-xs"><i class="fa-solid fa-money-bill mr-1"></i>Tiền mặt (COD)</span>`;
            
            let paymentStatus = o.TrangThai === 'HoanThanh' 
                ? `<span class="text-green-600 font-bold text-xs"><i class="fa-solid fa-check"></i> Đã thu tiền</span>`
                : `<span class="text-xs italic text-gray-400">Chờ giao</span>`;

            // --- 3. Xử lý Nút Bấm (QUAN TRỌNG) ---
            let actionBtns = '';

            // Nếu Chờ Duyệt -> Hiện nút Duyệt
            if (o.TrangThai === 'ChoDuyet') {
                actionBtns = `<button onclick="approveOrder(${o.MaDonHang})" class="bg-indigo-600 text-white px-3 py-1 rounded text-xs hover:bg-indigo-700 ml-2" title="Duyệt đơn"><i class="fa-solid fa-check"></i> Duyệt</button>`;
            } 
            // Nếu Đang Giao -> Hiện nút "Đã Giao" (Hoàn tất)
            else if (o.TrangThai === 'DaDuyet') {
                actionBtns = `<button onclick="completeOrder(${o.MaDonHang})" class="bg-green-600 text-white px-3 py-1 rounded text-xs hover:bg-green-700 ml-2 shadow" title="Xác nhận đã giao hàng"><i class="fa-solid fa-box-check"></i> Đã giao</button>`;
            }

            const btnView = `<button onclick="viewOrderDetails(${o.MaDonHang})" class="bg-blue-100 text-blue-600 px-3 py-1 rounded text-xs hover:bg-blue-200" title="Xem chi tiết"><i class="fa-solid fa-eye"></i> Xem</button>`;

            return `
            <tr class="border-b hover:bg-gray-50 text-sm transition">
                <td class="p-4 font-bold text-indigo-900">#${o.MaDonHang}</td>
                <td class="p-4">${new Date(o.NgayDat).toLocaleString('vi-VN')}</td>
                <td class="p-4 font-medium">${o.HoTen || 'Khách vãng lai'}</td>
                <td class="p-4 font-bold text-slate-700">${parseInt(o.TongTien).toLocaleString()}đ</td>
                <td class="p-4">${ptttBadge}</td>
                <td class="p-4">${paymentStatus}</td>
                <td class="p-4 text-center">${statusBadge}</td>
                <td class="p-4 text-center">
                    <div class="flex items-center justify-center gap-1">
                        ${btnView}
                        ${actionBtns}
                    </div>
                </td>
            </tr>`;
        }).join('');
    } catch(e) { console.error(e); }
}

// --- Thêm hàm gọi API Hoàn tất ---
async function completeOrder(id) {
    if(!confirm("Xác nhận đơn hàng này đã giao thành công và đã thu tiền?")) return;
    try {
        const res = await fetch(`${API_URL}/api/don-hang/hoan-thanh`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ maDonHang: id })
        });
        const data = await res.json();
        if(data.success) {
            alert("✅ Cập nhật thành công!");
            fetchOrders(); // Tải lại danh sách
        } else {
            alert("Lỗi: " + data.message);
        }
    } catch(e) { alert("Lỗi kết nối!"); }
}

async function approveOrder(id) {
    try {
        await fetch(`${API_URL}/api/don-hang/duyet-don`, {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ maDonHang: id })
        });
        fetchOrders();
    } catch (e) { alert("Lỗi!"); }
}

async function renderBookings() {
    const container = document.getElementById('booking-list-container');
    if (!container) return;

    try {
        const res = await fetch(`${API_URL}/api/admin/bookings`);
        const bookings = await res.json();

        container.innerHTML = bookings.map(b => {
            const date = new Date(b.ThoiGianHen).toLocaleString('vi-VN');
            
            // --- LOGIC XỬ LÝ MÀU SẮC (BADGE) ---
            let statusBadge = '';
            // Chuẩn hóa chuỗi về chữ thường để so sánh cho chính xác (daxacnhan == DaDuyet)
            const statusRaw = b.TrangThai ? b.TrangThai.trim() : ''; 
            const statusLower = statusRaw.toLowerCase();

            if (statusLower === 'choduyet') {
                statusBadge = `<span class="bg-yellow-100 text-yellow-700 px-3 py-1 rounded-full text-xs font-bold border border-yellow-200">Chờ duyệt</span>`;
            } 
            // Bắt tất cả các trường hợp đã duyệt
            else if (['daduyet', 'daxacnhan', 'completed'].includes(statusLower)) {
                statusBadge = `<span class="bg-green-100 text-green-700 px-3 py-1 rounded-full text-xs font-bold border border-green-200">Đã duyệt</span>`;
            } 
            else if (['dahuy', 'cancelled'].includes(statusLower)) {
                statusBadge = `<span class="bg-red-100 text-red-700 px-3 py-1 rounded-full text-xs font-bold border border-red-200">Đã hủy</span>`;
            } 
            else {
                statusBadge = `<span class="bg-gray-100 text-gray-600 px-3 py-1 rounded-full text-xs font-bold">${statusRaw}</span>`;
            }

            // --- NÚT DUYỆT (Chỉ hiện khi trạng thái là Chờ duyệt) ---
            const btnConfirm = statusLower === 'choduyet'
                ? `<button onclick="confirmBooking(${b.MaLichHen})" class="ml-2 text-white bg-indigo-600 hover:bg-indigo-700 px-3 py-1 rounded text-xs font-bold transition shadow-sm">Duyệt ngay</button>`
                : '';

            return `
            <tr class="border-b hover:bg-gray-50 transition text-sm">
                <td class="p-4">
                    <div class="font-bold text-slate-700">${b.TenKhachHang}</div>
                    <div class="text-xs text-gray-400">${b.SoDienThoai || '---'}</div>
                </td>
                <td class="p-4 text-slate-600">${b.TenDichVu}</td>
                <td class="p-4 font-mono text-slate-600 text-xs">${date}</td>
                <td class="p-4 text-gray-500 italic text-xs max-w-[150px] truncate" title="${b.GhiChu || ''}">${b.GhiChu || ''}</td>
                <td class="p-4 text-center">
                    <div class="flex items-center justify-center gap-2">
                        ${statusBadge} 
                        ${btnConfirm}
                    </div>
                </td>
            </tr>`;
        }).join('');
    } catch (err) { console.error("Lỗi render bookings:", err); }
}

async function confirmBooking(id) {
    try {
        await fetch(`${API_URL}/api/admin/bookings/confirm`, {
            method: 'PUT', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ maLichHen: id })
        });
        renderBookings();
    } catch(err) { alert('Lỗi!'); }
}

async function renderProductList(id, limit, type) {
    try {
        const res = await fetch(`${API_URL}/api/products`);
        let products = await res.json();
        
        // Các bộ lọc giữ nguyên
        if (type === 1) products = products.filter(p => p.MaDanhMuc == 1);
        if (type === 'not-pet') products = products.filter(p => p.MaDanhMuc != 1);
        if (limit) products = products.slice(0, limit);
        
        const container = document.getElementById(id);
        if (!container) return;
        
        container.innerHTML = ''; 
        const template = document.getElementById('template-product-card');
        
        products.forEach(p => {
            const clone = template.content.cloneNode(true);
            
            // Xử lý ảnh và tên (Click để xem chi tiết)
            const imgEl = clone.querySelector('.prod-img');
            imgEl.src = p.HinhAnh || 'https://placedog.net/300/300'; // Thêm ảnh backup nếu lỗi
            imgEl.onclick = () => viewProductDetail(p.MaSanPham);
            imgEl.style.cursor = 'pointer';

            const nameEl = clone.querySelector('.prod-name');
            nameEl.innerText = p.TenSanPham;
            nameEl.onclick = () => viewProductDetail(p.MaSanPham);
            nameEl.style.cursor = 'pointer';
            
            // Điền thông tin giá
            clone.querySelector('.prod-sku').innerText = p.MaSKU;
            clone.querySelector('.prod-price').innerText = parseInt(p.GiaBan).toLocaleString();
            
            // --- ĐOẠN ĐÃ SỬA LẠI (QUAN TRỌNG) ---
            const btnAdd = clone.querySelector('.prod-btn-add');
            if (btnAdd) {
                btnAdd.onclick = (e) => {
                    e.stopPropagation(); // Ngăn việc mở modal chi tiết khi bấm nút Mua
                    addToCart(p.MaSanPham, 'product'); // Gọi hàm thêm giỏ hàng
                };
            }
            // ------------------------------------

            container.appendChild(clone);
        });
    } catch (e) { console.error(e); }
}

// ==================================================================
// HÀM XỬ LÝ ĐẶT LỊCH SPA
// ==================================================================

// 1. Hàm mở Modal (Sửa lỗi openBookingModal is not defined)
function openBookingModal(serviceId, serviceName) {
    if (!currentUser) {
        alert("Vui lòng đăng nhập để đặt lịch!");
        openModal('login'); // Mở form đăng nhập nếu chưa login
        return;
    }
    
    // Điền thông tin vào Modal
    document.getElementById('book-service-id').value = serviceId;
    document.getElementById('book-service-name').innerText = serviceName;
    document.getElementById('book-date').value = ''; // Reset ngày
    document.getElementById('book-time').value = ''; // Reset giờ
    
    // Hiển thị Modal
    document.getElementById('booking-modal').classList.remove('hidden');
}

// 2. Hàm đóng Modal
function closeBookingModal() {
    document.getElementById('booking-modal').classList.add('hidden');
}

// 3. Hàm Gửi yêu cầu đặt lịch về Server
async function submitBooking() {
    const serviceId = document.getElementById('book-service-id').value;
    const date = document.getElementById('book-date').value;
    const time = document.getElementById('book-time').value;
    const note = document.getElementById('book-note').value;

    if (!date || !time) {
        alert("Vui lòng chọn đầy đủ Ngày và Giờ!");
        return;
    }

    // Kiểm tra ngày đặt không được là ngày quá khứ
    const selectedDate = new Date(`${date}T${time}`);
    if (selectedDate < new Date()) {
        alert("Không thể đặt lịch trong quá khứ!");
        return;
    }

    try {
        const res = await fetch(`${API_URL}/api/bookings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                maKhachHang: currentUser.MaTaiKhoan,
                maDichVu: serviceId,
                ngayHen: date,
                gioHen: time,
                ghiChu: note
            })
        });

        const data = await res.json();
        if (data.success) {
            alert("✅ " + data.message);
            closeBookingModal();
            // Chuyển hướng sang xem lịch sử nếu muốn
            // loadView('history'); 
        } else {
            alert("Lỗi: " + (data.message || "Đặt lịch thất bại"));
        }
    } catch (err) {
        alert("Lỗi kết nối server!");
        console.error(err);
    }
}

async function renderServices() {
    try {
        const res = await fetch(`${API_URL}/api/services`);
        const data = await res.json();
        const container = document.getElementById('services-grid');
        if (!container) return;
        container.innerHTML = data.map(s => `
            <div class="bg-white p-6 rounded-2xl shadow-sm border flex gap-6 group hover:shadow-lg transition">
                <div class="w-32 h-32 overflow-hidden rounded-xl cursor-pointer" onclick="viewServiceDetail(${s.MaDichVu})">
                    <img src="${s.HinhAnh || 'https://placedog.net/300/300'}" class="w-full h-full object-cover group-hover:scale-110 transition duration-500">
                </div>
                
                <div class="flex-1 flex flex-col">
                    <h4 class="text-xl font-bold cursor-pointer hover:text-indigo-600" onclick="viewServiceDetail(${s.MaDichVu})">
                        ${s.TenDichVu}
                    </h4>
                    <p class="text-sm text-gray-500 mb-2 line-clamp-2">${s.MoTa}</p>
                    
                    <div class="mb-3">
                        <button onclick="viewServiceDetail(${s.MaDichVu})" class="text-xs text-indigo-500 font-bold underline hover:text-indigo-700">
                            <i class="fa-solid fa-star text-yellow-400 mr-1"></i>Xem đánh giá & Chi tiết
                        </button>
                    </div>

                    <div class="mt-auto flex justify-between items-center">
                        <span class="text-lg font-black text-pink-500">${parseInt(s.GiaDichVu).toLocaleString()}đ</span>
                        <button onclick="openBookingModal(${s.MaDichVu}, '${s.TenDichVu}')" class="bg-pink-500 text-white font-bold py-2 px-6 rounded-xl shadow-md hover:bg-pink-600 transition-colors">
                            Đặt ngay
                        </button>
                    </div>
                </div>
            </div>`).join('');
    } catch (e) { console.error(e); }
}

async function submitBooking() {
    const data = {
        maKhachHang: currentUser.MaTaiKhoan,
        maDichVu: document.getElementById('book-service-id').value,
        ngayHen: document.getElementById('book-date').value,
        gioHen: document.getElementById('book-time').value,
        ghiChu: document.getElementById('book-note').value
    };
    if(!data.ngayHen || !data.gioHen) return alert("Thiếu ngày/giờ!");
    try {
        await fetch(`${API_URL}/api/bookings`, {
            method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
        });
        alert("Đã đặt lịch!"); closeModal();
    } catch(e) { alert("Lỗi!"); }
}
// ==================================================================
// THỐNG KÊ (DASHBOARD) - ĐÃ CẬP NHẬT
// ==================================================================

async function loadStats(type = 'day') {
    // 1. Xử lý giao diện nút bấm
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.classList.remove('bg-indigo-50', 'text-indigo-600', 'font-bold');
        btn.classList.add('text-gray-500', 'font-medium');
    });

    // Nếu chọn custom (từ lịch), không highlight nút nào hoặc xử lý riêng
    if (type !== 'custom') {
        const activeBtn = document.getElementById(`btn-${type}`);
        if (activeBtn) {
            activeBtn.classList.add('bg-indigo-50', 'text-indigo-600', 'font-bold');
            activeBtn.classList.remove('text-gray-500', 'font-medium');
        }
        // Reset ô lịch về rỗng nếu bấm nút có sẵn
        document.getElementById('stats-date-picker').value = '';
    }

    // 2. Chuẩn bị tham số
    let url = `${API_URL}/api/admin/stats?type=${type}`;
    
    // Nếu là chọn lịch, lấy giá trị ngày
    if (type === 'custom') {
        const dateVal = document.getElementById('stats-date-picker').value;
        if (!dateVal) return; // Chưa chọn ngày thì không làm gì
        url += `&date=${dateVal}`;
    }

    // 3. Gọi API
    try {
        const res = await fetch(url);
        const data = await res.json();

        animateValue("stat-orders", data.orders);
        animateValue("stat-bookings", data.bookings);
        document.getElementById('stat-revenue').innerText = parseInt(data.revenue).toLocaleString('vi-VN') + 'đ';

    } catch (err) {
        console.error("Lỗi tải thống kê:", err);
    }
}
// --- HÀM HIỆU ỨNG SỐ NHẢY (BẮT BUỘC PHẢI CÓ) ---
function animateValue(id, end) {
    const obj = document.getElementById(id);
    if (!obj) return;
    
    // Nếu số liệu bằng 0 thì hiện luôn, không cần chạy hiệu ứng
    if (end === 0) {
        obj.innerHTML = 0;
        return;
    }

    let start = 0;
    const duration = 1000; // Thời gian chạy hiệu ứng (1 giây)
    let startTimestamp = null;

    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        obj.innerHTML = Math.floor(progress * (end - start) + start);
        if (progress < 1) {
            window.requestAnimationFrame(step);
        } else {
            obj.innerHTML = end;
        }
    };
    window.requestAnimationFrame(step);
}

// --- HÀM XEM CHI TIẾT SẢN PHẨM ---
async function viewProductDetail(id) {
    try {
        // 1. Gọi API lấy chi tiết sản phẩm từ Server
        const res = await fetch(`${API_URL}/api/products/${id}`);
        if (!res.ok) throw new Error("Không tìm thấy sản phẩm");
        const p = await res.json();

        if (p) {
            // 2. Chuẩn hóa dữ liệu cho khớp với định dạng của hàm openProductModal
            const mappedItem = {
                id: p.MaSanPham,
                name: p.TenSanPham,
                sku: p.MaSKU,
                price: p.GiaBan,
                image: p.HinhAnh,
                description: p.MoTa,
                stock: p.SoLuongTon,
                // Sản phẩm thường thì không có giới tính/tuổi
                gender: null, 
                ageDisplay: null
            };

            // 3. Gọi hàm mở modal chuẩn (Lúc này đánh giá sẽ được tải tự động)
            openProductModal(mappedItem, 'product');
        }
    } catch (e) { 
        console.error(e);
        alert("Lỗi tải chi tiết sản phẩm!"); 
    }
}

// --- HÀM XEM CHI TIẾT ĐƠN HÀNG (ADMIN) ---
async function viewOrderDetails(orderId) {
    try {
        const res = await fetch(`${API_URL}/api/orders/${orderId}/details`);
        const items = await res.json();

        document.getElementById('detail-order-id').innerText = '#' + orderId;
        
        // --- HIỂN THỊ THÔNG TIN GIAO HÀNG (Lấy từ dòng đầu tiên) ---
        if (items.length > 0) {
            const info = items[0];
            document.getElementById('detail-customer-name').innerText = info.TenNguoiNhan || 'Không có tên';
            document.getElementById('detail-customer-phone').innerText = info.SoDienThoaiNhan || '---';
            document.getElementById('detail-customer-address').innerText = info.DiaChiGiaoHang || 'Tại cửa hàng';
            
            // --- SỬA ĐOẠN NÀY ĐỂ HIỆN PHƯƠNG THỨC THANH TOÁN ---
            let paymentText = 'Tiền mặt (COD)';
            if (info.PhuongThucTT === 'BANK') paymentText = 'Chuyển khoản Ngân hàng';
            
            // Gộp Ghi chú và Phương thức thanh toán vào chung 1 dòng để dễ xem
            document.getElementById('detail-order-note').innerText = `${info.GhiChu || 'Không có ghi chú'} | Hình thức: ${paymentText}`;
            // ---------------------------------------------------
        }
        // -----------------------------------------------------------

        const container = document.getElementById('order-details-list');
        container.innerHTML = '';

        items.forEach(item => {
            const price = item.DonGia || 0;
            const total = item.ThanhTien || (price * item.SoLuong);
            const row = `
                <tr class="border-b hover:bg-indigo-50">
                    <td class="p-3 flex items-center gap-3">
                        <img src="${item.HinhAnh || 'https://placedog.net/100/100'}" class="w-10 h-10 rounded object-cover border">
                        <span class="font-bold text-slate-700">${item.TenSanPham}</span>
                    </td>
                    <td class="p-3 text-center">${parseInt(price).toLocaleString()}đ</td>
                    <td class="p-3 text-center font-bold">x${item.SoLuong}</td>
                    <td class="p-3 text-right font-bold text-indigo-600">${parseInt(total).toLocaleString()}đ</td>
                </tr>
            `;
            container.innerHTML += row;
        });

        document.getElementById('order-details-modal').classList.remove('hidden');
    } catch (e) { alert("Lỗi tải chi tiết: " + e.message); }
}
// ==================================================================
// QUẢN LÝ SẢN PHẨM ADMIN
// ==================================================================

// 1. Render danh sách bảng
// =========================================================
// CẬP NHẬT: QUẢN LÝ KHO (SẢN PHẨM + THÚ CƯNG)
// =========================================================

// 1. Render danh sách Admin
async function renderAdminProducts() {
    const container = document.getElementById('admin-product-list');
    if (!container) return;

    try {
        const res = await fetch(`${API_URL}/api/admin/product-list`);
        const items = await res.json();

        container.innerHTML = items.map(item => {
            const isHidden = item.active === false || item.active === 0;
            
            // Badge trạng thái
            const statusBadge = isHidden 
                ? `<span class="bg-red-100 text-red-600 px-2 py-1 rounded-full text-xs font-bold">Đã ẩn/Bán</span>`
                : `<span class="bg-green-100 text-green-600 px-2 py-1 rounded-full text-xs font-bold">Đang bán</span>`;
            
            // Badge phân loại (để dễ nhìn)
            const typeBadge = item.type === 'pet'
                ? `<span class="bg-pink-100 text-pink-600 text-[10px] px-2 rounded border border-pink-200">Thú cưng</span>`
                : `<span class="bg-blue-100 text-blue-600 text-[10px] px-2 rounded border border-blue-200">Sản phẩm</span>`;

            const rowOpacity = isHidden ? 'opacity-50 bg-gray-50' : '';

            return `
            <tr class="border-b hover:bg-gray-50 ${rowOpacity}">
                <td class="p-4"><img src="${item.image}" class="w-12 h-12 object-cover rounded border"></td>
                <td class="p-4">
                    <div class="flex items-center gap-2">
                        <div class="font-bold text-gray-700">${item.name}</div>
                        ${typeBadge}
                    </div>
                    <div class="text-xs text-gray-400">Mã: ${item.sku || '---'}</div>
                </td>
                <td class="p-4 font-bold text-indigo-600">${parseInt(item.price).toLocaleString()}đ</td>
                <td class="p-4 text-center font-mono">${item.stock}</td>
                <td class="p-4 text-center">${statusBadge}</td>
                <td class="p-4 text-center">
                    ${item.type === 'product' ? 
                        `<button onclick="openEditProduct(${item.id})" class="text-blue-500 hover:bg-blue-50 p-2 rounded" title="Sửa"><i class="fa-solid fa-pen"></i></button>` : 
                        `<button class="text-gray-300 p-2 cursor-not-allowed"><i class="fa-solid fa-pen"></i></button>`
                    }
                    
                    ${!isHidden ? `<button onclick="deleteItem(${item.id}, '${item.type}')" class="text-red-500 hover:bg-red-50 p-2 rounded ml-2" title="Xóa"><i class="fa-solid fa-trash"></i></button>` : ''}
                </td>
            </tr>`;
        }).join('');
    } catch (e) { console.error(e); }
}

// 2. Hàm Xóa chung (Tự động gọi đúng API dựa vào type)
async function deleteItem(id, type) {
    if (!confirm(`Bạn chắc chắn muốn XÓA ${type === 'pet' ? 'thú cưng' : 'sản phẩm'} này?`)) return;
    
    // Chọn URL API phù hợp
    const url = type === 'pet' 
        ? `${API_URL}/api/admin/pets/delete/${id}`
        : `${API_URL}/api/admin/products/delete/${id}`;

    try {
        const res = await fetch(url, { method: 'DELETE' });
        const result = await res.json();
        
        if (result.success) {
            alert("✅ Đã xóa thành công!");
            renderAdminProducts(); // Tải lại bảng
        } else {
            alert("Lỗi: " + result.message);
        }
    } catch (e) { alert("Lỗi server!"); }
}

async function openEditProduct(id) {
    try {
        const res = await fetch(`${API_URL}/api/products/${id}`);
        const p = await res.json();
        
        // Điền dữ liệu cũ vào Form
        document.getElementById('edit-id').value = p.MaSanPham;
        document.getElementById('edit-name').value = p.TenSanPham;
        document.getElementById('edit-sku').value = p.MaSKU;
        document.getElementById('edit-price').value = p.GiaBan;
        
        // --- QUAN TRỌNG: Điền số lượng tồn kho cũ ---
        document.getElementById('edit-stock').value = p.SoLuongTon || 0;
        // --------------------------------------------

        document.getElementById('edit-cate').value = p.MaDanhMuc;
        document.getElementById('edit-img').value = p.HinhAnh;
        document.getElementById('edit-desc').value = p.MoTa || '';

        document.getElementById('edit-product-modal').classList.remove('hidden');
    } catch (e) { 
        console.error(e);
        alert("Lỗi tải dữ liệu sản phẩm!"); 
    }
}

// 2. Cập nhật hàm Gửi dữ liệu (để lưu dữ liệu mới)

async function submitEditProduct() {
    // 1. Lấy giá trị từ các ô input
    const stockVal = document.getElementById('edit-stock').value;

    const data = {
        id: document.getElementById('edit-id').value,
        ten: document.getElementById('edit-name').value,
        sku: document.getElementById('edit-sku').value,
        gia: document.getElementById('edit-price').value,
        
        // --- QUAN TRỌNG: Phải lấy giá trị tồn kho ở đây ---
        tonKho: stockVal ? parseInt(stockVal) : 0, 
        // -------------------------------------------------

        danhMuc: document.getElementById('edit-cate').value,
        hinhAnh: document.getElementById('edit-img').value,
        moTa: document.getElementById('edit-desc').value
    };

    // 2. Gửi lên Server
    try {
        const res = await fetch(`${API_URL}/api/admin/products/update`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        const result = await res.json();
        
        if (result.success) {
            alert("✅ Cập nhật thành công!");
            document.getElementById('edit-product-modal').classList.add('hidden');
            renderAdminProducts(); // Tải lại bảng để thấy số lượng mới
        } else {
            alert("❌ Lỗi: " + result.message);
        }
    } catch (e) { 
        console.error(e);
        alert("Lỗi server!"); 
    }
}

// 3. Xóa sản phẩm (Ẩn đi)
async function deleteProduct(id) {
    if (!confirm("Bạn chắc chắn muốn XÓA sản phẩm này? (Sản phẩm sẽ bị ẩn khỏi trang chủ)")) return;
    try {
        const res = await fetch(`${API_URL}/api/admin/products/delete/${id}`, { method: 'DELETE' });
        const result = await res.json();
        if (result.success) {
            alert("Đã xóa thành công!");
            renderAdminProducts();
        } else alert("Lỗi: " + result.message);
    } catch (e) { alert("Lỗi server!"); }
}
// ============================================================
// KHU VỰC XỬ LÝ TÌM KIẾM & CHI TIẾT SẢN PHẨM
// ============================================================

// 1. XỬ LÝ TÌM KIẾM
// --- HÀM XỬ LÝ TÌM KIẾM THÔNG MINH (PHÂN QUYỀN) ---
async function handleEnterSearch(event) {
    if (event.key === 'Enter') {
        const keyword = document.getElementById('search-input').value.trim();
        if (!keyword) return;

        // 1. Kiểm tra vai trò
        const role = currentUser ? currentUser.VaiTro : 'guest';
        
        // Chuyển sang màn hình kết quả
        loadView('search-results'); // Bạn cần đảm bảo có <div id="view-search-results"> trong HTML
        document.getElementById('search-keyword').innerText = `"${keyword}"`;
        const grid = document.getElementById('search-grid');
        grid.innerHTML = '<div class="col-span-4 text-center py-8"><i class="fa-solid fa-spinner fa-spin text-2xl text-indigo-600"></i></div>';
        document.getElementById('no-result').classList.add('hidden');

        // ============================================================
        // TRƯỜNG HỢP 1: ADMIN HOẶC NHÂN VIÊN -> TÌM KHÁCH HÀNG
        // ============================================================
        if (role === 'admin' || role === 'nhanvien') {
            try {
                const res = await fetch(`/api/admin/search-customer?keyword=${encodeURIComponent(keyword)}`);
                const json = await res.json();
                
                grid.innerHTML = ''; // Xóa loading
                grid.className = "flex flex-col gap-6"; // Đổi layout thành danh sách dọc

                if (json.data && json.data.length > 0) {
                    json.data.forEach(item => {
                        // Render từng khách hàng
                        const cus = item.info;
                        const ordersHTML = item.orders.length > 0 
                            ? item.orders.map(o => `<div class="text-xs border-b py-1 flex justify-between"><span>#${o.MaDonHang} (${new Date(o.NgayDat).toLocaleDateString()})</span> <b class="${o.TrangThai==='DaHuy'?'text-red-500':'text-green-600'}">${o.TrangThai}</b></div>`).join('')
                            : '<span class="text-xs text-gray-400">Chưa có đơn hàng</span>';

                        const bookingsHTML = item.bookings.length > 0
                            ? item.bookings.map(b => `<div class="text-xs border-b py-1 flex justify-between"><span>${b.TenDichVu} (${new Date(b.ThoiGianHen).toLocaleDateString()})</span> <b class="text-pink-600">${b.TrangThai}</b></div>`).join('')
                            : '<span class="text-xs text-gray-400">Chưa có lịch hẹn</span>';

                        const card = document.createElement('div');
                        card.className = "bg-white p-6 rounded-xl shadow border border-indigo-100";
                        card.innerHTML = `
                            <div class="flex justify-between items-start mb-4 border-b pb-2">
                                <div>
                                    <h3 class="text-lg font-bold text-indigo-700"><i class="fa-solid fa-user mr-2"></i>${cus.TenHienThi}</h3>
                                    <p class="text-sm text-gray-600"><i class="fa-solid fa-phone mr-2"></i>${cus.SoDienThoai}</p>
                                    <p class="text-xs text-gray-400">${cus.Email || 'Không có email'}</p>
                                </div>
                                <span class="bg-indigo-100 text-indigo-600 px-3 py-1 rounded-full text-xs font-bold">Khách hàng</span>
                            </div>
                            <div class="grid grid-cols-2 gap-6">
                                <div class="bg-gray-50 p-3 rounded-lg">
                                    <h4 class="font-bold text-sm text-gray-700 mb-2">📦 Đơn hàng gần đây</h4>
                                    ${ordersHTML}
                                </div>
                                <div class="bg-pink-50 p-3 rounded-lg">
                                    <h4 class="font-bold text-sm text-pink-700 mb-2">📅 Lịch Spa gần đây</h4>
                                    ${bookingsHTML}
                                </div>
                            </div>
                        `;
                        grid.appendChild(card);
                    });
                } else {
                    document.getElementById('no-result').classList.remove('hidden');
                    document.getElementById('no-result').innerHTML = `<p>Không tìm thấy khách hàng nào có SĐT hoặc tên chứa "${keyword}"</p>`;
                }
            } catch (e) { console.error(e); alert("Lỗi tìm kiếm admin"); }
        } 
        
        // ============================================================
        // TRƯỜNG HỢP 2: KHÁCH HÀNG -> TÌM SẢN PHẨM (GIỮ NGUYÊN CŨ)
        // ============================================================
        else {
            grid.className = "grid grid-cols-1 md:grid-cols-4 gap-6"; // Layout lưới cho sản phẩm
            try {
                const res = await fetch(`/api/search?keyword=${encodeURIComponent(keyword)}`);
                const result = await res.json();
                grid.innerHTML = ''; 

                if (result.data && result.data.length > 0) {
                    result.data.forEach(item => {

                        const card = document.createElement('div');
                        card.className = "bg-white p-4 rounded-2xl shadow-sm border border-slate-100 hover:shadow-xl transition group cursor-pointer h-full flex flex-col";
                        card.onclick = function() { loadDetailById(item.id, item.type); };
                        
                        const label = item.type === 'pet' 
                            ? '<span class="absolute top-2 right-2 bg-pink-500 text-white text-[10px] font-bold px-2 py-1 rounded-full shadow">Thú cưng</span>' 
                            : '<span class="absolute top-2 right-2 bg-indigo-500 text-white text-[10px] font-bold px-2 py-1 rounded-full shadow">Sản phẩm</span>';

                        card.innerHTML = `
                            <div class="h-40 overflow-hidden rounded-xl mb-3 relative bg-gray-50 flex items-center justify-center">
                                <img src="${item.image || 'https://placedog.net/400/400'}" class="h-full w-full object-cover group-hover:scale-110 transition duration-500">
                                ${label}
                            </div>
                            <h4 class="font-bold text-slate-700 truncate text-lg">${item.name}</h4>
                            <div class="mt-auto flex justify-between items-center pt-2">
                                <span class="text-indigo-600 font-black text-lg">${parseInt(item.price).toLocaleString()}đ</span>
                            </div>`;
                        grid.appendChild(card);
                    });
                } else {
                    document.getElementById('no-result').classList.remove('hidden');
                }
            } catch (err) { console.error(err); }
        }
    }
}

// 2. HÀM TẢI CHI TIẾT (Dùng cho cả Search và Click thường)
async function loadDetailById(id, type) {
    try {
        if (type === 'pet') {
            // Lấy danh sách thú cưng để lọc (do chưa có API get by ID riêng cho pet)
            const res = await fetch('/api/pets');
            const data = await res.json();
            const pet = data.data.find(p => p.id == id);
            
            if (pet) {
                // Map dữ liệu cho khớp với hàm openProductModal
                const mappedPet = {
                    id: pet.id,
                    name: pet.name,
                    sku: `PET-${pet.id}`,
                    price: pet.price,
                    image: pet.image,
                    description: pet.description || "Đang cập nhật mô tả...",
                    stock: 1,
                    gender: pet.gender,
                    ageDisplay: pet.ageDisplay
                };
                openProductModal(mappedPet, 'pet');
            }
        } else {
            // Lấy chi tiết sản phẩm thường
            const res = await fetch(`/api/products/${id}`);
            if(!res.ok) throw new Error('Không tìm thấy sản phẩm');
            const product = await res.json();
            
            const mappedProduct = {
                id: product.MaSanPham,
                name: product.TenSanPham,
                sku: product.MaSKU,
                price: product.GiaBan,
                image: product.HinhAnh,
                description: product.MoTa,
                stock: product.SoLuongTon
            };
            openProductModal(mappedProduct, 'product');
        }
    } catch (err) {
        console.error(err);
        alert("Không thể tải thông tin chi tiết.");
    }
}

// 3. HÀM MỞ MODAL CHI TIẾT
// --- HÀM MỞ MODAL CHI TIẾT ĐA NĂNG (Pet, Product, Service) ---
function openProductModal(item, type) {
    // 1. Điền dữ liệu chung
    document.getElementById('detail-img').src = item.image || 'https://via.placeholder.com/300';
    document.getElementById('detail-name').innerText = item.name;
    // Dịch vụ thì không có kho/SKU, nên ẩn hoặc để trống
    document.getElementById('detail-sku').innerText = type === 'service' ? '' : `SKU: ${item.sku || '---'} | Kho: ${item.stock || 0}`;
    document.getElementById('detail-price').innerText = formatCurrency(item.price);
    document.getElementById('detail-desc').innerText = item.description || "Chưa có mô tả chi tiết.";

    // 2. Xử lý giao diện nút bấm theo từng loại
    const petInfoDiv = document.getElementById('detail-pet-info');
    const addBtn = document.getElementById('detail-add-btn');

    // Reset trạng thái
    petInfoDiv.classList.add('hidden');

    if (type === 'pet' || item.gender) { 
        // --- A. LÀ THÚ CƯNG ---
        petInfoDiv.classList.remove('hidden');
        document.getElementById('detail-gender').innerText = item.gender || "Chưa rõ";
        document.getElementById('detail-age').innerText = item.ageDisplay || "Chưa rõ";
        
        addBtn.innerHTML = '<i class="fa-solid fa-cart-plus mr-2"></i> Thêm Thú Cưng';
        addBtn.className = "bg-pink-500 hover:bg-pink-600 text-white px-6 py-2 rounded-lg font-bold shadow-lg transition w-full";
        addBtn.onclick = () => { addToCart(item.id, 'pet'); closeModal(); };

    } else if (type === 'service') {
        // --- B. LÀ DỊCH VỤ (SPA) ---
        addBtn.innerHTML = '<i class="fa-solid fa-calendar-check mr-2"></i> Đặt Lịch Ngay';
        addBtn.className = "bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg font-bold shadow-lg transition w-full animate-pulse";
        
        // Khi bấm thì chuyển sang mở form Đặt lịch
        addBtn.onclick = () => {
            closeModal(); // Đóng modal chi tiết
            openBookingModal(item.id, item.name); // Mở modal đặt lịch
        };

    } else {
        // --- C. LÀ SẢN PHẨM THƯỜNG ---
        addBtn.innerHTML = '<i class="fa-solid fa-cart-plus mr-2"></i> Thêm vào giỏ';
        addBtn.className = "bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg font-bold shadow-lg transition w-full";
        addBtn.onclick = () => { addToCart(item.id, 'product'); closeModal(); };
    }

    // 3. Tải đánh giá (Quan trọng)
    loadReviewsForModal(item.id, type); 
    
    // 4. Hiển thị Modal
    document.getElementById('product-detail-modal').classList.remove('hidden');
}


// --- HÀM HIỂN THỊ DANH SÁCH THÚ CƯNG TỪ BẢNG ThuCung ---
async function renderPetList(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    container.innerHTML = '<div class="col-span-4 text-center py-8"><i class="fa-solid fa-circle-notch fa-spin text-indigo-500 text-2xl"></i></div>';

    try {
        // Gọi API lấy danh sách thú cưng (API này ta đã viết ở server.js)
        const res = await fetch('/api/pets');
        const json = await res.json();
        
        // API trả về format { success: true, data: [...] }
        const pets = json.data; 

        if (!pets || pets.length === 0) {
            container.innerHTML = '<div class="col-span-4 text-center text-gray-500 italic">Chưa có thú cưng nào đang bán.</div>';
            return;
        }

        container.innerHTML = '';
        
        pets.forEach(pet => {
            const card = document.createElement('div');
            card.className = "bg-white p-4 rounded-2xl shadow-sm border border-slate-100 hover:shadow-xl hover:-translate-y-1 transition duration-300 flex flex-col group h-full cursor-pointer";
            
            // Khi click vào thẻ thì mở Modal chi tiết (type = 'pet')
            card.onclick = () => openProductModal(pet, 'pet');

            card.innerHTML = `
                <div class="h-48 overflow-hidden rounded-xl mb-4 bg-gray-50 flex items-center justify-center relative">
                    <img src="${pet.image || 'https://placedog.net/400/400'}" class="h-full w-full object-cover group-hover:scale-110 transition duration-500">
                    
                    <div class="absolute top-2 left-2 flex gap-1">
                        <span class="bg-pink-500 text-white text-[10px] font-bold px-2 py-1 rounded-full shadow">
                            ${pet.gender === 'Đực' ? '<i class="fa-solid fa-mars"></i>' : '<i class="fa-solid fa-venus"></i>'} ${pet.ageDisplay}
                        </span>
                    </div>

                    <button class="absolute bottom-3 right-3 bg-pink-600 text-white w-10 h-10 rounded-full shadow-lg translate-y-10 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition duration-300 flex items-center justify-center hover:bg-pink-700">
                        <i class="fa-solid fa-paw"></i>
                    </button>
                </div>
                
                <div class="flex-1 flex flex-col">
                    <span class="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1">${pet.breed || 'Thú cưng'}</span>
                    <h4 class="font-bold text-slate-700 text-lg mb-1 truncate">${pet.name}</h4>
                    <div class="mt-auto flex items-center gap-2">
                        <span class="text-pink-600 font-black text-xl">${formatCurrency(pet.price)}</span>
                    </div>
                </div>
            `;
            const btnAdd = card.querySelector('button');
            if (btnAdd) {
                btnAdd.onclick = (e) => {
                    e.stopPropagation(); // Ngăn không cho mở Modal chi tiết khi bấm nút Mua
                    addToCart(pet.id, 'pet'); // Gọi hàm thêm vào giỏ với type='pet'
                };
            }
            container.appendChild(card);
        });

    } catch (err) {
        console.error(err);
        container.innerHTML = '<p class="text-red-500 text-center">Lỗi tải dữ liệu!</p>';
    }
}

function logout() { localStorage.removeItem('currentUser'); location.reload(); }
function addStaff() { alert('Tính năng admin...'); }
// --- HÀM THÊM SẢN PHẨM MỚI (Thay thế cho dòng alert cũ) ---
async function addProduct() {
    // 1. Lấy dữ liệu từ form
    const sku = document.getElementById('prod-sku').value.trim();
    const ten = document.getElementById('prod-name').value.trim();
    const gia = document.getElementById('prod-price').value;
    const danhMuc = document.getElementById('prod-dm').value;
    const hinhAnh = document.getElementById('prod-img').value.trim();
    const moTa = document.getElementById('prod-desc').value.trim();

    // 2. Kiểm tra dữ liệu
    if (!sku || !ten || !gia) {
        alert("Vui lòng nhập SKU, Tên và Giá sản phẩm!");
        return;
    }

    // 3. Gửi về Server
    try {
        const res = await fetch('/api/admin/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sku: sku,
                ten: ten,
                gia: gia,
                danhMuc: danhMuc,
                hinhAnh: hinhAnh,
                moTa: moTa
            })
        });

        const result = await res.json();

        if (result.success) {
            alert("✅ " + result.message);
            
            // Xóa trắng form để nhập tiếp
            document.getElementById('prod-sku').value = '';
            document.getElementById('prod-name').value = '';
            document.getElementById('prod-price').value = '';
            document.getElementById('prod-img').value = '';
            document.getElementById('prod-desc').value = '';
            
            // tự động chuyển về trang danh sách sau khi thêm:
            loadView('manage-products'); 
        } else {
            alert("❌ Lỗi: " + result.message);
        }
    } catch (err) {
        console.error(err);
        alert("Lỗi kết nối Server!");
    }
}
// ==================================================================
// QUẢN LÝ NHÂN VIÊN
// ==================================================================

// 1. Render Danh sách
async function renderStaffList() {
    const container = document.getElementById('staff-list-container');
    container.innerHTML = '<tr><td colspan="6" class="text-center py-4">Đang tải...</td></tr>';

    try {
        const res = await fetch(`${API_URL}/api/admin/staff`);
        const list = await res.json();

        if(list.length === 0) {
            container.innerHTML = '<tr><td colspan="6" class="text-center py-4 italic text-gray-400">Chưa có nhân viên nào.</td></tr>';
            return;
        }

        container.innerHTML = list.map(s => `
            <tr class="hover:bg-gray-50 border-b">
                <td class="p-4 font-mono text-gray-500">#${s.MaTaiKhoan}</td>
                <td class="p-4 font-bold text-gray-700">${s.HoTen}</td>
                <td class="p-4 text-indigo-600 font-medium">${s.TenDangNhap}</td>
                <td class="p-4">${s.SoDienThoai || '---'}</td>
                <td class="p-4 text-center">
                    ${s.TrangThai 
                        ? '<span class="bg-green-100 text-green-700 px-2 py-1 rounded text-xs font-bold">Hoạt động</span>' 
                        : '<span class="bg-red-100 text-red-700 px-2 py-1 rounded text-xs font-bold">Đã khóa</span>'}
                </td>
                <td class="p-4 text-center">
                    <button onclick='openEditStaff(${JSON.stringify(s)})' class="text-blue-500 hover:bg-blue-100 p-2 rounded mr-2"><i class="fa-solid fa-pen-to-square"></i></button>
                    ${s.TrangThai ? `<button onclick="deleteStaff(${s.MaTaiKhoan})" class="text-red-500 hover:bg-red-100 p-2 rounded"><i class="fa-solid fa-lock"></i></button>` : ''}
                </td>
            </tr>
        `).join('');

    } catch (e) { console.error(e); }
}

// 2. Mở Modal Thêm mới
function openStaffModal() {
    document.getElementById('staff-modal-title').innerText = "Thêm Nhân Viên Mới";
    document.getElementById('staff-id').value = ""; // Rỗng là thêm mới
    document.getElementById('staff-fullname').value = "";
    document.getElementById('staff-username').value = "";
    document.getElementById('staff-username').disabled = false; // Cho phép nhập user
    document.getElementById('staff-phone').value = "";
    document.getElementById('staff-password').value = "";
    document.getElementById('staff-status-group').classList.add('hidden'); // Ẩn chọn trạng thái khi thêm
    
    document.getElementById('staff-modal').classList.remove('hidden');
}

// 3. Mở Modal Sửa (Nhận vào object nhân viên)
function openEditStaff(staff) {
    document.getElementById('staff-modal-title').innerText = "Sửa Thông Tin Nhân Viên";
    document.getElementById('staff-id').value = staff.MaTaiKhoan;
    document.getElementById('staff-fullname').value = staff.HoTen;
    document.getElementById('staff-username').value = staff.TenDangNhap;
    document.getElementById('staff-username').disabled = true; // Không cho sửa username
    document.getElementById('staff-phone').value = staff.SoDienThoai;
    document.getElementById('staff-password').value = ""; // Reset pass
    
    // Hiện chọn trạng thái
    document.getElementById('staff-status-group').classList.remove('hidden');
    document.getElementById('staff-status').value = staff.TrangThai ? "1" : "0";

    document.getElementById('staff-modal').classList.remove('hidden');
}

// 4. Lưu Nhân viên (Xử lý cả Thêm và Sửa)
async function submitSaveStaff() {
    const id = document.getElementById('staff-id').value;
    const hoTen = document.getElementById('staff-fullname').value.trim();
    const tenDangNhap = document.getElementById('staff-username').value.trim();
    const sdt = document.getElementById('staff-phone').value.trim();
    const matKhau = document.getElementById('staff-password').value;
    const trangThai = document.getElementById('staff-status').value === "1";

    if (!hoTen || !tenDangNhap) return alert("Vui lòng nhập tên và tài khoản!");
    
    // Nếu là thêm mới thì bắt buộc có mật khẩu
    if (!id && !matKhau) return alert("Vui lòng nhập mật khẩu!");

    const url = id ? `${API_URL}/api/admin/staff` : `${API_URL}/api/admin/staff`;
    const method = id ? 'PUT' : 'POST';
    
    const body = {
        id: id,
        hoTen, 
        tenDangNhap, 
        sdt, 
        matKhau,
        trangThai
    };

    try {
        const res = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await res.json();
        
        if (data.success) {
            alert("✅ " + data.message);
            document.getElementById('staff-modal').classList.add('hidden');
            renderStaffList();
        } else {
            alert("❌ Lỗi: " + data.message);
        }
    } catch (e) { alert("Lỗi server!"); }
}

// 5. Khóa nhân viên
async function deleteStaff(id) {
    if(!confirm("Bạn có chắc muốn KHÓA tài khoản nhân viên này?")) return;
    try {
        const res = await fetch(`${API_URL}/api/admin/staff/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if(data.success) {
            alert("Đã khóa!");
            renderStaffList();
        }
    } catch (e) { alert("Lỗi server!"); }
}
// ==================================================================
// LOGIC ĐÁNH GIÁ SẢN PHẨM & DỊCH VỤ
// ==================================================================

let currentReviewItemId = null;
let currentReviewType = 'product'; // 'product' hoặc 'service'

// 1. Helper: Render ngôi sao
function renderStarsHTML(soSao) {
    let html = '';
    for(let i=1; i<=5; i++) {
        html += `<i class="fa-solid fa-star ${i <= soSao ? 'text-yellow-400' : 'text-gray-300'} text-xs"></i>`;
    }
    return html;
}

// 2. Chọn số sao khi viết đánh giá
function setRating(star) {
    document.getElementById('selected-rating').value = star;
    const stars = document.querySelectorAll('#star-rating-input i');
    stars.forEach((s, index) => {
        if(index < star) s.classList.add('text-yellow-400');
        else s.classList.remove('text-yellow-400');
    });
}

function toggleReviewForm() {
    if(!currentUser) return alert("Vui lòng đăng nhập để đánh giá!");
    document.getElementById('review-form').classList.toggle('hidden');
}

// 3. Load Đánh giá vào Modal Chi Tiết
async function loadReviewsForModal(id, type) {
    currentReviewItemId = id;
    currentReviewType = type;
    
    // Reset form
    document.getElementById('review-content').value = '';
    document.getElementById('review-form').classList.add('hidden');
    setRating(5);

    try {
        const res = await fetch(`${API_URL}/api/reviews/${type}/${id}`);
        const data = await res.json();
        
        // Hiển thị số sao trung bình
        const avg = data.rating.TrungBinh ? data.rating.TrungBinh.toFixed(1) : 0;
        const count = data.rating.TongSo;
        document.getElementById('avg-rating-badge').innerHTML = `${avg} <i class="fa-solid fa-star text-yellow-500"></i> (${count} ĐG)`;

        // Render danh sách
        const list = document.getElementById('review-list');
        if(data.reviews.length === 0) {
            list.innerHTML = '<p class="text-gray-400 text-xs italic text-center">Chưa có đánh giá nào.</p>';
            return;
        }

        list.innerHTML = data.reviews.map(r => `
            <div class="bg-gray-50 p-3 rounded-lg border border-gray-100">
                <div class="flex justify-between items-center mb-1">
                    <span class="font-bold text-xs text-indigo-700">${r.TenHienThi}</span>
                    <span class="text-[10px] text-gray-400">${new Date(r.NgayTao).toLocaleDateString()}</span>
                </div>
                <div class="mb-1">${renderStarsHTML(r.SoSao)}</div>
                <p class="text-gray-600 text-sm">${r.BinhLuan}</p>
                
                ${r.PhanHoi ? `
                    <div class="mt-2 ml-2 pl-2 border-l-2 border-indigo-200 bg-indigo-50 p-1 rounded text-xs text-gray-600">
                        <b class="text-indigo-600"><i class="fa-solid fa-reply"></i> Shop phản hồi:</b> ${r.PhanHoi}
                    </div>
                ` : ''}
            </div>
        `).join('');

    } catch (e) { console.error(e); }
}

// 4. Gửi đánh giá
async function submitReview() {
    const soSao = document.getElementById('selected-rating').value;
    const binhLuan = document.getElementById('review-content').value.trim();

    if(!binhLuan) return alert("Vui lòng viết nội dung đánh giá!");

    try {
        const res = await fetch(`${API_URL}/api/reviews`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                maKhachHang: currentUser.MaTaiKhoan, // Lưu ý: API cần xử lý lấy MaKhachHang từ MaTaiKhoan nếu chưa có
                maMuc: currentReviewItemId,
                loai: currentReviewType,
                soSao: soSao,
                binhLuan: binhLuan
            })
        });
        const data = await res.json();
        if(data.success) {
            alert("Cảm ơn bạn đã đánh giá!");
            loadReviewsForModal(currentReviewItemId, currentReviewType); // Reload lại list
        } else {
            alert("Lỗi: " + data.message);
        }
    } catch(e) { alert("Lỗi kết nối!"); }
}

// 5. ADMIN: Load danh sách quản lý
async function loadAdminReviews() {
    const container = document.getElementById('admin-review-list');
    container.innerHTML = '<tr><td colspan="6" class="text-center py-4">Đang tải...</td></tr>';

    try {
        const res = await fetch(`${API_URL}/api/admin/reviews`);
        const list = await res.json();

        container.innerHTML = list.map(r => `
            <tr class="hover:bg-gray-50 border-b">
                <td class="p-4 font-bold text-gray-700">${r.TenHienThi}</td>
                <td class="p-4 text-xs">
                    <span class="block font-bold">${r.TenMuc}</span>
                    <span class="text-gray-400">(${r.Loai})</span>
                </td>
                <td class="p-4 w-24">${renderStarsHTML(r.SoSao)}</td>
                <td class="p-4 text-sm text-gray-600 max-w-xs break-words">${r.BinhLuan}</td>
                <td class="p-4">
                    ${r.PhanHoi 
                        ? `<div class="text-xs text-green-600 bg-green-50 p-2 rounded">${r.PhanHoi}</div>` 
                        : `<div class="flex gap-1">
                             <input id="rep-${r.MaDanhGia}" class="border rounded px-2 py-1 text-xs w-full" placeholder="Nhập trả lời...">
                             <button onclick="replyReview(${r.MaDanhGia})" class="bg-indigo-600 text-white px-2 rounded text-xs"><i class="fa-solid fa-paper-plane"></i></button>
                           </div>`
                    }
                </td>
                <td class="p-4 text-center">
                    <button onclick="deleteReview(${r.MaDanhGia})" class="text-red-500 hover:bg-red-100 p-2 rounded" title="Ẩn đánh giá"><i class="fa-solid fa-eye-slash"></i></button>
                </td>
            </tr>
        `).join('');
    } catch(e) { console.error(e); }
}

// 6. ADMIN: Phản hồi
async function replyReview(id) {
    const text = document.getElementById(`rep-${id}`).value.trim();
    if(!text) return;
    try {
        await fetch(`${API_URL}/api/admin/reviews/reply`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ id: id, phanHoi: text })
        });
        loadAdminReviews();
    } catch(e) { alert("Lỗi!"); }
}

// 7. ADMIN: Xóa/Ẩn
async function deleteReview(id) {
    if(!confirm("Ẩn đánh giá này?")) return;
    try {
        await fetch(`${API_URL}/api/admin/reviews/${id}`, { method: 'DELETE' });
        loadAdminReviews();
    } catch(e) { alert("Lỗi!"); }
}
// ==================================================================
// CHỨC NĂNG HỒ SƠ & ĐỔI MẬT KHẨU
// ==================================================================

// 1. Mở Modal và điền thông tin (Đã thêm logic khóa Nhân viên)
function openProfileModal() {
    if (!currentUser) return alert("Vui lòng đăng nhập!");
    
    // Điền dữ liệu
    document.getElementById('profile-name').value = currentUser.HoTen || '';
    document.getElementById('profile-phone').value = currentUser.SoDienThoai || '';
    document.getElementById('profile-email').value = currentUser.Email || '';
    document.getElementById('profile-address').value = currentUser.DiaChi || ''; 
    document.getElementById('profile-old-pass').value = '';
    document.getElementById('profile-new-pass').value = '';

    // --- KIỂM TRA VAI TRÒ ĐỂ KHÓA ---
    const isStaff = currentUser.VaiTro === 'nhanvien';
    const btnSave = document.querySelector('#profile-modal button[onclick="submitUpdateProfile()"]');
    const btnPass = document.querySelector('#profile-modal button[onclick="submitChangePassword()"]');
    const inputs = document.querySelectorAll('#profile-modal input');

    if (isStaff) {
        // Nếu là nhân viên: Vô hiệu hóa nhập liệu và ẩn nút
        inputs.forEach(inp => {
            inp.disabled = true;
            inp.classList.add('bg-gray-100', 'cursor-not-allowed');
        });
        
        btnSave.style.display = 'none'; // Ẩn nút lưu
        btnPass.style.display = 'none'; // Ẩn nút đổi pass

        // (Tùy chọn) Thêm thông báo
        if(!document.getElementById('staff-warning')) {
            const warning = document.createElement('div');
            warning.id = 'staff-warning';
            warning.className = 'col-span-2 bg-yellow-100 text-yellow-700 p-2 rounded text-center font-bold text-sm mb-4';
            warning.innerHTML = '<i class="fa-solid fa-lock"></i> Tài khoản nhân viên được quản lý bởi Admin. Bạn không thể tự chỉnh sửa.';
            document.querySelector('#profile-modal .grid').prepend(warning);
        } else {
            document.getElementById('staff-warning').classList.remove('hidden');
        }

    } else {
        // Nếu là Khách/Admin: Cho phép sửa bình thường
        inputs.forEach(inp => {
            inp.disabled = false;
            inp.classList.remove('bg-gray-100', 'cursor-not-allowed');
        });
        btnSave.style.display = 'block';
        btnPass.style.display = 'block';
        if(document.getElementById('staff-warning')) {
            document.getElementById('staff-warning').classList.add('hidden');
        }
    }
    // --------------------------------

    document.getElementById('profile-modal').classList.remove('hidden');
}

// 2. Cập nhật thông tin cá nhân
async function submitUpdateProfile() {
    const hoTen = document.getElementById('profile-name').value.trim();
    const sdt = document.getElementById('profile-phone').value.trim();
    const email = document.getElementById('profile-email').value.trim();
    const diaChi = document.getElementById('profile-address').value.trim();

    if (!hoTen || !sdt) return alert("Họ tên và SĐT không được để trống!");

    try {
        const res = await fetch(`${API_URL}/api/user/profile`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                maTaiKhoan: currentUser.MaTaiKhoan,
                hoTen, sdt, email, diaChi
            })
        });

        const data = await res.json();
        if (data.success) {
            alert("✅ " + data.message);
            
            // Cập nhật lại biến currentUser và localStorage
            // Giữ lại các trường cũ, chỉ ghi đè trường mới
            currentUser = { ...currentUser, ...data.user, DiaChi: diaChi }; 
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
            
            // Cập nhật giao diện bên ngoài
            updateUI(); 
            document.getElementById('profile-modal').classList.add('hidden');
        } else {
            alert("❌ Lỗi: " + data.message);
        }
    } catch (e) { alert("Lỗi kết nối server!"); }
}

// 3. Đổi mật khẩu
async function submitChangePassword() {
    const oldPass = document.getElementById('profile-old-pass').value;
    const newPass = document.getElementById('profile-new-pass').value;

    if (!oldPass || !newPass) return alert("Vui lòng nhập đầy đủ mật khẩu!");
    if (newPass.length < 6) return alert("Mật khẩu mới phải từ 6 ký tự!");

    try {
        const res = await fetch(`${API_URL}/api/user/change-password`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                maTaiKhoan: currentUser.MaTaiKhoan,
                matKhauCu: oldPass,
                matKhauMoi: newPass
            })
        });

        const data = await res.json();
        if (data.success) {
            alert("✅ Đổi mật khẩu thành công! Vui lòng đăng nhập lại.");
            logout(); // Đăng xuất để người dùng đăng nhập lại
        } else {
            alert("❌ Lỗi: " + data.message);
        }
    } catch (e) { alert("Lỗi kết nối server!"); }
}
// --- HÀM XEM CHI TIẾT DỊCH VỤ ---
async function viewServiceDetail(id) {
    try {
        const res = await fetch(`${API_URL}/api/services/${id}`);
        if (!res.ok) throw new Error("Lỗi tải dịch vụ");
        const s = await res.json();

        // Map dữ liệu dịch vụ sang chuẩn chung
        const mappedItem = {
            id: s.MaDichVu,
            name: s.TenDichVu,
            price: s.GiaDichVu,
            image: s.HinhAnh,
            description: s.MoTa,
            // Các trường không dùng
            sku: null,
            stock: null,
            gender: null
        };

        openProductModal(mappedItem, 'service');

    } catch (e) { console.error(e); alert("Không thể xem chi tiết dịch vụ!"); }
}
// ==================================================================
// LOGIC CHAT REALTIME (CLIENT & ADMIN)
// ==================================================================

let currentChatCustomerId = null; // ID khách hàng mà Admin đang chat

// --- KHỞI TẠO SOCKET KHI LOGIN ---
function initChatSystem() {
    if (!currentUser) {
        document.getElementById('customer-chat-widget').classList.add('hidden');
        return;
    }

    // Kết nối room chat riêng
    socket.emit('join_chat_room', currentUser.MaTaiKhoan);

    if (!currentUser) {
        const widget = document.getElementById('customer-chat-widget');
        if(widget) widget.classList.add('hidden');
        return;
    }

    // Kết nối room chat riêng
    socket.emit('join_chat_room', currentUser.MaTaiKhoan);

    // Chuẩn hóa vai trò về chữ thường để so sánh chính xác
    const role = currentUser.VaiTro.trim().toLowerCase();

    // 1. Nếu là KHÁCH HÀNG: Hiện nút chat
    if (role === 'khachhang') {
        const widget = document.getElementById('customer-chat-widget');
        if (widget) {
            widget.classList.remove('hidden'); // Hiện nút
        } else {
            console.error("Lỗi: Không tìm thấy thẻ ID 'customer-chat-widget' trong HTML");
        }
        
        // Lắng nghe tin nhắn
        socket.on('receive_message', (data) => {
            appendMessage('chat-messages', data.content, data.isAdmin ? 'incoming' : 'outgoing');
            if (document.getElementById('chat-window').classList.contains('hidden')) {
                document.getElementById('chat-badge').classList.remove('hidden');
            }
            scrollToBottom('chat-messages');
        });
    }

    // Nếu là ADMIN/NHÂN VIÊN
    if (currentUser.VaiTro === 'admin' || currentUser.VaiTro === 'nhanvien') {
        // Lắng nghe có tin nhắn mới từ khách bất kỳ
        socket.on('staff_new_message', (data) => {
            // Nếu đang mở trang chat thì reload list
            if (!document.getElementById('view-admin-chat').classList.contains('hidden')) {
                loadAdminConversations(); 
                // Nếu đang chat đúng với người đó thì hiện luôn
                if (currentChatCustomerId == data.senderId) {
                    appendMessage('admin-chat-box', data.content, 'incoming');
                    scrollToBottom('admin-chat-box');
                }
            } else {
                // Hiện thông báo (Notification)
                alert(`💬 Có tin nhắn mới từ khách hàng (ID: ${data.senderId})`);
            }
        });
    }
}
// ------------------------------------------------------------------
// A. LOGIC PHÍA KHÁCH HÀNG
// ------------------------------------------------------------------
function toggleChatWindow() {
    const win = document.getElementById('chat-window');
    win.classList.toggle('hidden');
    document.getElementById('chat-badge').classList.add('hidden');
    
    if (!win.classList.contains('hidden')) {
        loadChatHistory(currentUser.MaTaiKhoan, 'chat-messages');
    }
}

async function sendClientMessage() {
    const input = document.getElementById('chat-input-client');
    const content = input.value.trim();
    if (!content) return;

    // Gửi lên server
    socket.emit('client_send_message', {
        senderId: currentUser.MaTaiKhoan,
        content: content
    });

    // Hiện ngay lên UI của mình
    // (Thực ra server sẽ emit lại receive_message, nhưng ta hiện luôn cho nhanh cũng được)
    // Ở đây mình đợi server emit lại cho đồng bộ
    input.value = '';
}

// ------------------------------------------------------------------
// B. LOGIC PHÍA ADMIN
// ------------------------------------------------------------------
async function loadAdminConversations() {
    const list = document.getElementById('admin-chat-list');
    list.innerHTML = '<p class="text-center p-4 text-gray-400"><i class="fa-solid fa-spinner fa-spin"></i></p>';

    try {
        const res = await fetch(`${API_URL}/api/admin/chat/conversations`);
        const users = await res.json();
        
        list.innerHTML = users.map(u => `
            <div onclick="openAdminChat(${u.MaTaiKhoan}, '${u.HoTen}')" class="p-4 border-b hover:bg-indigo-50 cursor-pointer transition ${currentChatCustomerId == u.MaTaiKhoan ? 'bg-indigo-50 border-l-4 border-indigo-600' : ''}">
                <div class="font-bold text-gray-800">${u.HoTen}</div>
                <div class="text-xs text-gray-500 truncate">${u.LastMsg || 'Hình ảnh/File'}</div>
                <div class="text-[10px] text-gray-400 mt-1">${new Date(u.LastTime).toLocaleString()}</div>
            </div>
        `).join('');
    } catch (e) { console.error(e); }
}

async function openAdminChat(customerId, customerName) {
    currentChatCustomerId = customerId;
    document.getElementById('current-chat-user').innerText = customerName;
    
    // --- QUAN TRỌNG: 2 dòng này giúp hiện ô chat ---
    document.getElementById('admin-chat-header').classList.remove('hidden');
    document.getElementById('admin-chat-header').classList.add('flex'); // Thêm flex để căn chỉnh đẹp
    
    document.getElementById('admin-chat-input-area').classList.remove('hidden');
    // Highlight user đang chọn
    loadAdminConversations(); 

    // Load lịch sử
    await loadChatHistory(customerId, 'admin-chat-box');
}

async function sendAdminMessage() {
    const input = document.getElementById('chat-input-admin');
    const content = input.value.trim();
    if (!content || !currentChatCustomerId) return;

    socket.emit('staff_send_message', {
        senderId: currentUser.MaTaiKhoan,
        targetCustomerId: currentChatCustomerId,
        content: content
    });

    // Hiện lên UI Admin (Outgoing)
    appendMessage('admin-chat-box', content, 'outgoing');
    scrollToBottom('admin-chat-box');
    input.value = '';
}

// ------------------------------------------------------------------
// C. HÀM CHUNG (Helper)
// ------------------------------------------------------------------
async function loadChatHistory(customerId, containerId) {
    const container = document.getElementById(containerId);
    container.innerHTML = '<p class="text-center text-gray-400 text-xs py-2">Đang tải lịch sử...</p>';

    try {
        const res = await fetch(`${API_URL}/api/chat/history/${customerId}`);
        const msgs = await res.json();
        
        container.innerHTML = '';
        msgs.forEach(m => {
            // Xác định chiều tin nhắn
            // Nếu container là của Client: tin của client là outgoing
            // Nếu container là của Admin: tin của admin là outgoing
            let type = 'incoming';
            
            if (containerId === 'chat-messages') { 
                // Client View: Tin mình gửi là outgoing
                if (m.MaNguoiGui === currentUser.MaTaiKhoan) type = 'outgoing';
            } else {
                // Admin View: Tin Staff gửi là outgoing
                if (['admin','nhanvien'].includes(m.VaiTro)) type = 'outgoing';
            }

            appendMessage(containerId, m.NoiDung, type);
        });
        scrollToBottom(containerId);
    } catch (e) { console.error(e); }
}

function appendMessage(containerId, content, type) {
    const container = document.getElementById(containerId);
    const div = document.createElement('div');
    
    if (type === 'outgoing') {
        div.className = "flex justify-end";
        div.innerHTML = `<div class="bg-indigo-600 text-white px-4 py-2 rounded-2xl rounded-tr-none max-w-[80%] text-sm shadow">${content}</div>`;
    } else {
        div.className = "flex justify-start";
        div.innerHTML = `<div class="bg-white border text-gray-800 px-4 py-2 rounded-2xl rounded-tl-none max-w-[80%] text-sm shadow-sm">${content}</div>`;
    }
    container.appendChild(div);
}

function scrollToBottom(id) {
    const div = document.getElementById(id);
    if (div) {
        div.scrollTop = div.scrollHeight;
    }
}

function handleEnterChat(e, type) {
    if (e.key === 'Enter') {
        if (type === 'client') sendClientMessage();
        else sendAdminMessage();
    }
}
// Hàm đóng sidebar chat của admin
function closeAdminChatSidebar() {
    const chatView = document.getElementById('view-admin-chat');
    chatView.classList.add('hidden');
    // Tùy chọn: Nếu muốn khi đóng chat thì quay về trang chủ hoặc trang trước đó
    // loadView('home');
}
// Kiểm tra xem nút có tồn tại không rồi mới gắn sự kiện (Để tránh lỗi null)
const btnExcel = document.getElementById('btnExportExcel');
if (btnExcel) {
    btnExcel.addEventListener('click', async function() {
        try {
            alert("Đang tạo file báo cáo, vui lòng đợi...");
            
            const response = await fetch('/api/reports/export-excel');
            if (!response.ok) throw new Error("Lỗi mạng hoặc lỗi server");

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `BaoCao_PetShop_${new Date().toISOString().slice(0,10)}.xlsx`;
            document.body.appendChild(a);
            a.click();
            
            a.remove();
            window.URL.revokeObjectURL(url);

        } catch (error) {
            console.error(error);
            alert("Không thể xuất file excel. Vui lòng thử lại!");
        }
    });
}