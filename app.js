// Supabase Configuration
const SUPABASE_URL = "https://vvvhrsslefzkhqdeupmt.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ2dmhyc3NsZWZ6a2hxZGV1cG10Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk3OTczNjIsImV4cCI6MjA5NTM3MzM2Mn0.Vm2epQLY-7Vc3JqQUiqhNUYOTmzdo1saqsHjoNvxx5E";

// Initialize Supabase Client
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// State Management
let products = [];
let cartItems = [];
let activeCategory = 'all';
let searchQuery = '';
let currentStep = 1;

// Get or Create Persistent Session ID for Cart
let sessionId = localStorage.getItem('poke_shop_session_id');
if (!sessionId) {
  sessionId = generateUUID();
  localStorage.setItem('poke_shop_session_id', sessionId);
}

// Generate UUID helper
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// DOM Elements
const productsGrid = document.getElementById('products-grid');
const productsLoader = document.getElementById('products-loader');
const productSearch = document.getElementById('product-search');
const navItems = document.querySelectorAll('.nav-item');
const btnCartToggle = document.getElementById('btn-cart-toggle');
const btnCartClose = document.getElementById('btn-cart-close');
const cartOverlay = document.getElementById('cart-overlay');
const cartDrawer = document.getElementById('cart-drawer');
const cartEmpty = document.getElementById('cart-empty');
const cartActiveContent = document.getElementById('cart-active-content');
const cartItemsList = document.getElementById('cart-items-list');
const cartTotal = document.getElementById('cart-total');
const cartCount = document.getElementById('cart-count');
const btnCartContinue = document.getElementById('btn-cart-continue');

// Checkout Wizard DOM Elements
const checkoutModalOverlay = document.getElementById('checkout-modal-overlay');
const checkoutModal = document.getElementById('checkout-modal');
const btnCheckout = document.getElementById('btn-checkout');
const btnModalClose = document.getElementById('btn-modal-close');
const checkoutItemsList = document.getElementById('checkout-items-list');
const checkoutGoodsPrice = document.getElementById('checkout-goods-price');
const checkoutShippingPrice = document.getElementById('checkout-shipping-price');
const checkoutTotalPrice = document.getElementById('checkout-total-price');

// Wizard Steps & Stepper Nodes
const stepPanes = document.querySelectorAll('.step-pane');
const stepNodes = document.querySelectorAll('.stepper .step');
const stepLines = document.querySelectorAll('.stepper .step-line');

// Wizard Buttons
const btnStep1Next = document.getElementById('btn-step1-next');
const btnStep2Prev = document.getElementById('btn-step2-prev');
const btnStep2Next = document.getElementById('btn-step2-next');
const btnStep3Prev = document.getElementById('btn-step3-prev');
const btnStep3Pay = document.getElementById('btn-step3-pay');
const btnSuccessClose = document.getElementById('btn-success-close');

// Shipping Form Inputs
const shippingForm = document.getElementById('shipping-form');
const shippingName = document.getElementById('shipping-name');
const shippingPhone = document.getElementById('shipping-phone');
const shippingZip = document.getElementById('shipping-zip');
const shippingAddress = document.getElementById('shipping-address');
const shippingAddressDetail = document.getElementById('shipping-address-detail');
const shippingMemo = document.getElementById('shipping-memo');

// Payment Options
const paymentOptions = document.querySelectorAll('.payment-option');
const receiptOrderNo = document.getElementById('receipt-order-no');
const receiptName = document.getElementById('receipt-name');
const receiptAddress = document.getElementById('receipt-address');
const receiptTotalPrice = document.getElementById('receipt-total-price');

// Toast Notification Container
const toastContainer = document.getElementById('toast-container');

// Core App Initialization
document.addEventListener('DOMContentLoaded', () => {
  fetchProducts();
  fetchCart();
  setupEventListeners();
});

// Event Listeners
function setupEventListeners() {
  // Search bar
  productSearch.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    renderProducts();
  });

  // Category Tabs
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      navItems.forEach(nav => nav.classList.remove('active'));
      item.classList.add('active');
      activeCategory = item.getAttribute('data-category');
      renderProducts();
    });
  });

  // Cart Drawer open/close
  btnCartToggle.addEventListener('click', toggleCartDrawer);
  btnCartClose.addEventListener('click', toggleCartDrawer);
  cartOverlay.addEventListener('click', toggleCartDrawer);
  btnCartContinue.addEventListener('click', toggleCartDrawer);

  // Checkout Wizard initiation
  btnCheckout.addEventListener('click', () => {
    toggleCartDrawer(); // close drawer
    openCheckoutWizard();
  });
  
  btnModalClose.addEventListener('click', closeCheckoutWizard);
  checkoutModalOverlay.addEventListener('click', (e) => {
    if (e.target === checkoutModalOverlay) closeCheckoutWizard();
  });

  // Wizard Navigation
  btnStep1Next.addEventListener('click', () => navigateToStep(2));
  
  btnStep2Prev.addEventListener('click', () => navigateToStep(1));
  btnStep2Next.addEventListener('click', () => {
    if (shippingForm.reportValidity()) {
      navigateToStep(3);
    }
  });

  btnStep3Prev.addEventListener('click', () => navigateToStep(2));
  btnStep3Pay.addEventListener('click', handleMockPurchase);

  btnSuccessClose.addEventListener('click', () => {
    closeCheckoutWizard();
    navigateToStep(1); // reset wizard state
  });

  // Payment Options Select Event
  paymentOptions.forEach(option => {
    option.addEventListener('click', () => {
      paymentOptions.forEach(opt => opt.classList.remove('active'));
      option.classList.add('active');
      option.querySelector('input').checked = true;
    });
  });
}

// Fetch Products from Supabase DB
async function fetchProducts() {
  try {
    const { data, error } = await supabaseClient
      .from('products')
      .select('*')
      .order('id', { ascending: true });

    if (error) throw error;

    products = data || [];
    productsLoader.style.display = 'none';
    productsGrid.style.display = 'grid';
    renderProducts();
  } catch (error) {
    console.error("Error fetching products:", error);
    showToast("데이터를 불러오는데 실패했습니다.", "error");
    productsLoader.innerHTML = `<p class="error-msg"><i class="fa-solid fa-triangle-exclamation"></i> 도감 데이터를 불러오지 못했습니다. 새로고침해 주세요.</p>`;
  }
}

// Render Products Grid
function renderProducts() {
  let filtered = products;

  // Category filter
  if (activeCategory !== 'all') {
    filtered = filtered.filter(p => p.category === activeCategory);
  }

  // Search filter
  if (searchQuery) {
    filtered = filtered.filter(p => 
      p.name.toLowerCase().includes(searchQuery) || 
      p.description.toLowerCase().includes(searchQuery)
    );
  }

  if (filtered.length === 0) {
    productsGrid.innerHTML = `
      <div class="no-results">
        <i class="fa-solid fa-ghost"></i>
        <h3>일치하는 굿즈가 없습니다.</h3>
        <p>다른 검색어나 카테고리를 선택해 보세요.</p>
      </div>
    `;
    productsGrid.style.display = 'block'; // for flex alignment
    return;
  }

  productsGrid.style.display = 'grid';
  productsGrid.innerHTML = filtered.map(product => `
    <article class="product-card">
      <span class="product-tag">${product.category}</span>
      <div class="product-image-container">
        <img src="${product.image_url}" alt="${product.name}" loading="lazy">
      </div>
      <div class="product-info">
        <h3 class="product-name">${product.name}</h3>
        <p class="product-desc">${product.description || ''}</p>
        <div class="product-bottom">
          <span class="product-price">${formatKRW(product.price)}</span>
          <button class="btn-add-cart" onclick="addToCart(${product.id}, '${escapeQuote(product.name)}')" aria-label="장바구니에 추가">
            <i class="fa-solid fa-cart-plus"></i>
          </button>
        </div>
      </div>
    </article>
  `).join('');
}

// Fetch Cart items from Supabase DB
async function fetchCart() {
  try {
    const { data, error } = await supabaseClient
      .from('cart_items')
      .select('*, products(*)')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });

    if (error) throw error;

    cartItems = data || [];
    updateCartUI();
  } catch (error) {
    console.error("Error fetching cart items:", error);
    showToast("장바구니 정보를 불러오지 못했습니다.", "error");
  }
}

// Add Item to Cart (Supabase Sync)
window.addToCart = async function(productId, productName) {
  try {
    // Check if product is already in local cache of cart
    const existing = cartItems.find(item => item.product_id === productId);

    if (existing) {
      const newQty = existing.quantity + 1;
      const { error } = await supabaseClient
        .from('cart_items')
        .update({ quantity: newQty })
        .eq('id', existing.id);

      if (error) throw error;
      existing.quantity = newQty;
    } else {
      const { data, error } = await supabaseClient
        .from('cart_items')
        .insert({
          session_id: sessionId,
          product_id: productId,
          quantity: 1
        })
        .select('*, products(*)')
        .single();

      if (error) throw error;
      if (data) cartItems.push(data);
    }

    updateCartUI();
    showToast(`🛒 ${productName}을(를) 장바구니에 담았습니다!`, "success");
  } catch (error) {
    console.error("Error adding to cart:", error);
    showToast("장바구니 담기에 실패했습니다.", "error");
  }
};

// Update Cart Quantity (Supabase Sync)
async function updateQty(cartId, change) {
  const item = cartItems.find(item => item.id === cartId);
  if (!item) return;

  const newQty = item.quantity + change;

  try {
    if (newQty <= 0) {
      // Remove item
      const { error } = await supabaseClient
        .from('cart_items')
        .delete()
        .eq('id', cartId);

      if (error) throw error;
      cartItems = cartItems.filter(item => item.id !== cartId);
      showToast("장바구니에서 상품을 제거했습니다.", "info");
    } else {
      // Update quantity
      const { error } = await supabaseClient
        .from('cart_items')
        .update({ quantity: newQty })
        .eq('id', cartId);

      if (error) throw error;
      item.quantity = newQty;
    }
    updateCartUI();
  } catch (error) {
    console.error("Error updating quantity:", error);
    showToast("수량 변경에 실패했습니다.", "error");
  }
}

// Remove Item from Cart (Supabase Sync)
async function removeCartItem(cartId) {
  try {
    const { error } = await supabaseClient
      .from('cart_items')
      .delete()
      .eq('id', cartId);

    if (error) throw error;

    cartItems = cartItems.filter(item => item.id !== cartId);
    updateCartUI();
    showToast("장바구니에서 상품을 제거했습니다.", "info");
  } catch (error) {
    console.error("Error removing cart item:", error);
    showToast("상품 제거에 실패했습니다.", "error");
  }
}

// Toggle Cart Drawer Visibility
function toggleCartDrawer() {
  cartDrawer.classList.toggle('active');
  cartOverlay.classList.toggle('active');
}

// Update Cart UI components
function updateCartUI() {
  const totalCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  cartCount.innerText = totalCount;

  if (cartItems.length === 0) {
    cartEmpty.style.display = 'flex';
    cartActiveContent.style.display = 'none';
    return;
  }

  cartEmpty.style.display = 'none';
  cartActiveContent.style.display = 'flex';

  cartItemsList.innerHTML = cartItems.map(item => {
    const product = item.products;
    if (!product) return '';
    return `
      <div class="cart-item">
        <div class="cart-item-img">
          <img src="${product.image_url}" alt="${product.name}">
        </div>
        <div class="cart-item-details">
          <h4>${product.name}</h4>
          <span class="price">${formatKRW(product.price)}</span>
          <div class="qty-controls">
            <button class="qty-btn" onclick="adjustItemQty('${item.id}', -1)" aria-label="수량 감소">-</button>
            <span class="qty-val">${item.quantity}</span>
            <button class="qty-btn" onclick="adjustItemQty('${item.id}', 1)" aria-label="수량 증가">+</button>
          </div>
        </div>
        <button class="btn-item-remove" onclick="deleteItem('${item.id}')" aria-label="삭제">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      </div>
    `;
  }).join('');

  // Calculate Total
  const total = cartItems.reduce((acc, item) => {
    const product = item.products;
    return acc + (product ? product.price * item.quantity : 0);
  }, 0);
  
  cartTotal.innerText = formatKRW(total);
}

// Global functions for inline HTML calls
window.adjustItemQty = function(cartId, change) {
  updateQty(cartId, change);
};

window.deleteItem = function(cartId) {
  removeCartItem(cartId);
};

// Checkout Wizard Functions
function openCheckoutWizard() {
  if (cartItems.length === 0) {
    showToast("장바구니가 비어 있습니다.", "error");
    return;
  }
  checkoutModalOverlay.classList.add('active');
  navigateToStep(1);
}

function closeCheckoutWizard() {
  checkoutModalOverlay.classList.remove('active');
}

function navigateToStep(step) {
  currentStep = step;
  
  // Render step panels
  stepPanes.forEach((pane, idx) => {
    if (idx + 1 === step) {
      pane.classList.add('active');
    } else {
      pane.classList.remove('active');
    }
  });

  // Update Stepper Headers visual state
  stepNodes.forEach((node, idx) => {
    const nodeStep = idx + 1;
    node.classList.remove('active', 'completed');
    
    if (nodeStep === step) {
      node.classList.add('active');
    } else if (nodeStep < step) {
      node.classList.add('completed');
    }
  });

  // Update Stepper Lines
  stepLines.forEach((line, idx) => {
    const lineStep = idx + 1;
    line.classList.remove('completed');
    if (lineStep < step) {
      line.classList.add('completed');
    }
  });

  // Render Step specific dynamic values
  if (step === 1) {
    renderStep1Summary();
  }
}

function renderStep1Summary() {
  checkoutItemsList.innerHTML = cartItems.map(item => {
    const product = item.products;
    if (!product) return '';
    return `
      <div class="checkout-item">
        <div class="checkout-item-info">
          <span class="checkout-item-name">${product.name}</span>
          <span class="checkout-item-qty">x ${item.quantity}</span>
        </div>
        <span class="checkout-item-price">${formatKRW(product.price * item.quantity)}</span>
      </div>
    `;
  }).join('');

  const goodsTotal = cartItems.reduce((acc, item) => {
    const product = item.products;
    return acc + (product ? product.price * item.quantity : 0);
  }, 0);
  const shipping = 3000;
  const totalPayable = goodsTotal + shipping;

  checkoutGoodsPrice.innerText = formatKRW(goodsTotal);
  checkoutShippingPrice.innerText = formatKRW(shipping);
  checkoutTotalPrice.innerText = formatKRW(totalPayable);
}

// Purchase Confirmation & DB Clearing (Supabase Integration)
async function handleMockPurchase() {
  btnStep3Pay.disabled = true;
  btnStep3Pay.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> 결제 승인 요청 중...`;

  const goodsTotal = cartItems.reduce((acc, item) => {
    const product = item.products;
    return acc + (product ? product.price * item.quantity : 0);
  }, 0);
  const finalPrice = goodsTotal + 3000;

  // Mock server response delay
  setTimeout(async () => {
    try {
      // CLEAR cart items from Supabase DB for this session
      const { error } = await supabaseClient
        .from('cart_items')
        .delete()
        .eq('session_id', sessionId);

      if (error) throw error;

      // Mock Receipt mapping
      const orderNo = `POKE-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.floor(1000 + Math.random() * 9000).toString(16).toUpperCase()}`;
      
      receiptOrderNo.innerText = orderNo;
      receiptName.innerText = `${shippingName.value}님`;
      receiptAddress.innerText = shippingAddress.value;
      receiptTotalPrice.innerText = formatKRW(finalPrice);

      // Reset internal cart state & UI
      cartItems = [];
      updateCartUI();

      btnStep3Pay.disabled = false;
      btnStep3Pay.innerHTML = `최종 결제 완료하기 <i class="fa-solid fa-wallet"></i>`;
      
      navigateToStep(4);
      showToast("🎉 모의 결제가 안전하게 처리되었습니다!", "success");
    } catch (err) {
      console.error("Purchase error:", err);
      btnStep3Pay.disabled = false;
      btnStep3Pay.innerHTML = `최종 결제 완료하기 <i class="fa-solid fa-wallet"></i>`;
      showToast("결제 처리 중 에러가 발생했습니다.", "error");
    }
  }, 2000);
}

// Helper: Format KRW Currency
function formatKRW(num) {
  return new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' }).format(num).replace('₩', '') + '원';
}

// Helper: Escape quote characters in strings for inline attributes
function escapeQuote(str) {
  return str.replace(/'/g, "\\'");
}

// Helper: Custom Toast System
function showToast(message, type = "success") {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = '<i class="fa-solid fa-circle-check" style="color: var(--success)"></i>';
  if (type === 'error') {
    icon = '<i class="fa-solid fa-circle-xmark" style="color: var(--primary)"></i>';
  } else if (type === 'info') {
    icon = '<i class="fa-solid fa-circle-info" style="color: var(--accent)"></i>';
  }

  toast.innerHTML = `
    <span class="toast-icon">${icon}</span>
    <span class="toast-message">${message}</span>
  `;

  toastContainer.appendChild(toast);

  // Remove toast after animation finishes
  setTimeout(() => {
    toast.style.animation = 'slideIn 0.3s ease-in reverse forwards';
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 3500);
}
