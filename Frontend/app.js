// --- CONFIGURATION GLOBAL ---
const API_URL = 'http://127.0.0.1:5000/api';

// Chart instances saved globally so we can wipe/rebuild them on updates
let categoryPieChartInstance = null;
let monthlyBarChartInstance = null;

// Run automatically on page initialization
document.addEventListener('DOMContentLoaded', () => {
    const currentPage = window.location.pathname;

    if (currentPage.includes('index.html') || currentPage === '/' || currentPage.endsWith('frontend/')) {
        setupAuthListeners();
        // Redirect to dashboard if token is already present
        if (localStorage.getItem('token')) {
            window.location.href = 'dashboard.html';
        }
    } else if (currentPage.includes('dashboard.html')) {
        // Protect Route: Route guard to kick users back out if they aren't authorized
        if (!localStorage.getItem('token')) {
            window.location.href = 'index.html';
        } else {
            setupDashboardListeners();
            loadDashboardData();
        }
    }
});

// --- AUTHENTICATION SCREEN ACTIONS ---
function setupAuthListeners() {
    const showSignup = document.getElementById('show-signup');
    const showLogin = document.getElementById('show-login');
    const loginBox = document.getElementById('login-box');
    const signupBox = document.getElementById('signup-box');

    // Toggle panels
    if (showSignup) {
        showSignup.addEventListener('click', (e) => {
            e.preventDefault();
            loginBox.classList.add('hidden');
            signupBox.classList.remove('hidden');
        });
    }
    if (showLogin) {
        showLogin.addEventListener('click', (e) => {
            e.preventDefault();
            signupBox.classList.add('hidden');
            loginBox.classList.remove('hidden');
        });
    }

    // SIGNUP SUBMIT ACTION
    document.getElementById('signup-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('signup-username').value;
        const password = document.getElementById('signup-password').value;
        const errDiv = document.getElementById('signup-error');
        const successDiv = document.getElementById('signup-success');

        errDiv.classList.add('hidden');
        successDiv.classList.add('hidden');

        try {
            const res = await fetch(`${API_URL}/auth/signup`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error || 'Signup failed');

            successDiv.textContent = data.message;
            successDiv.classList.remove('hidden');
            document.getElementById('signup-form').reset();
        } catch (err) {
            errDiv.textContent = err.message;
            errDiv.classList.remove('hidden');
        }
    });

    // LOGIN SUBMIT ACTION
    document.getElementById('login-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value;
        const password = document.getElementById('login-password').value;
        const errDiv = document.getElementById('login-error');

        errDiv.classList.add('hidden');

        try {
            const res = await fetch(`${API_URL}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error || 'Login failed');

            // Save access token securely to client environment state
            localStorage.setItem('token', data.token);
            localStorage.setItem('username', data.username);
            window.location.href = 'dashboard.html';
        } catch (err) {
            errDiv.textContent = err.message;
            errDiv.classList.remove('hidden');
        }
    });
}

// --- MAIN DASHBOARD WORKSPACE ENGINE ---
function setupDashboardListeners() {
    // Inject Custom Username layout text
    document.getElementById('welcome-user').textContent = `Welcome, ${localStorage.getItem('username')}`;

    // LOGOUT TRIGGER
    document.getElementById('logout-btn').addEventListener('click', () => {
        localStorage.clear();
        window.location.href = 'index.html';
    });

    // SET DEFAULT DATE ON INPUT TO TODAY
    document.getElementById('date').value = new Date().toISOString().split('T')[0];

    // TRANSACTION SUBMISSION ENGINE
    document.getElementById('transaction-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const amount = document.getElementById('amount').value;
        const type = document.getElementById('type').value;
        const category = document.getElementById('category').value;
        const date = document.getElementById('date').value;
        const description = document.getElementById('description').value;

        try {
            const res = await fetch(`${API_URL}/transactions`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({ amount, type, category, date, description })
            });

            if (!res.ok) throw new Error('Could not append transaction record.');

            document.getElementById('transaction-form').reset();
            document.getElementById('date').value = new Date().toISOString().split('T')[0];
            loadDashboardData(); // Refresh list and charts instantly
        } catch (err) {
            alert(err.message);
        }
    });

    // FILTER SUBMIT TRIGGERS
    document.getElementById('apply-filters').addEventListener('click', () => {
        const start = document.getElementById('filter-start').value;
        const end = document.getElementById('filter-end').value;
        loadDashboardData(start, end);
    });

    document.getElementById('clear-filters').addEventListener('click', () => {
        document.getElementById('filter-start').value = '';
        document.getElementById('filter-end').value = '';
        loadDashboardData();
    });
}

// --- DATA ACCESS LAYER ENGINE ---
async function loadDashboardData(startDate = '', endDate = '') {
    let url = `${API_URL}/transactions`;
    if (startDate || endDate) {
        url += `?start_date=${startDate}&end_date=${endDate}`;
    }

    try {
        const res = await fetch(url, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });

        if (res.status === 401) { // Session Expired or Handshake key failed
            localStorage.clear();
            window.location.href = 'index.html';
            return;
        }

        const transactions = await res.json();
        renderMetrics(transactions);
        renderTable(transactions);
        renderCharts(transactions);
    } catch (err) {
        console.error('Data pull error:', err);
    }
}

// Calculate and render top totals
function renderMetrics(transactions) {
    let income = 0;
    let expense = 0;

    transactions.forEach(t => {
        if (t.type === 'income') income += t.amount;
        else expense += t.amount;
    });

    const balance = income - expense;

    document.getElementById('total-balance').textContent = `₹${balance.toFixed(2)}`;
    document.getElementById('total-income').textContent = `₹${income.toFixed(2)}`;
    document.getElementById('total-expenses').textContent = `₹${expense.toFixed(2)}`;
}

// Build transaction history table array lines
function renderTable(transactions) {
    const tbody = document.getElementById('transaction-rows');
    tbody.innerHTML = ''; // Wipe existing rows

    if (transactions.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:gray;">No transactions tracked.</td></tr>`;
        return;
    }

    transactions.forEach(t => {
        const tr = document.createElement('tr');
        const sign = t.type === 'income' ? '+' : '-';
        const cssClass = t.type === 'income' ? 'td-income' : 'td-expense';

        tr.innerHTML = `
            <td>${t.date}</td>
            <td>${t.description || '-'}</td>
            <td>${t.category}</td>
            <td class="${cssClass}">${sign} ₹${t.amount.toFixed(2)}</td>
            <td><button class="btn-delete" onclick="deleteTransactionRecord(${t.id})">Delete</button></td>
        `;
        tbody.appendChild(tr);
    });
}

// DELETE ACTION ENGINE
async function deleteTransactionRecord(id) {
    if (!confirm("Are you sure you want to remove this record?")) return;

    try {
        const res = await fetch(`${API_URL}/transactions/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });

        if (!res.ok) throw new Error('Failed to wipe specific line record.');
        loadDashboardData();
    } catch (err) {
        alert(err.message);
    }
}

// --- DATA GRAPH COMPILING LAYER (Chart.js) ---
function renderCharts(transactions) {
    // 1. Compile Data Values for Category Pie Chart (Only for Expenses)
    const expenseCategories = {};
    let totalIncome = 0;
    let totalExpense = 0;

    transactions.forEach(t => {
        if (t.type === 'expense') {
            expenseCategories[t.category] = (expenseCategories[t.category] || 0) + t.amount;
            totalExpense += t.amount;
        } else {
            totalIncome += t.amount;
        }
    });

    // PIE CHART CONFIGURATION
    if (categoryPieChartInstance) categoryPieChartInstance.destroy();
    const ctxPie = document.getElementById('categoryPieChart').getContext('2d');
    categoryPieChartInstance = new Chart(ctxPie, {
        type: 'pie',
        data: {
            labels: Object.keys(expenseCategories),
            datasets: [{
                data: Object.values(expenseCategories),
                backgroundColor: ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899', '#6b7280']
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { title: { display: true, text: 'Expenses by Category' } }
        }
    });

    // BAR CHART CONFIGURATION (Income vs Expense comparison)
    if (monthlyBarChartInstance) monthlyBarChartInstance.destroy();
    const ctxBar = document.getElementById('monthlyBarChart').getContext('2d');
    monthlyBarChartInstance = new Chart(ctxBar, {
        type: 'bar',
        data: {
            labels: ['Total Cash Inflow/Outflow Overview'],
            datasets: [
                {
                    label: 'Income',
                    data: [totalIncome],
                    backgroundColor: '#10b981'
                },
                {
                    label: 'Expenses',
                    data: [totalExpense],
                    backgroundColor: '#ef4444'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { title: { display: true, text: 'Income vs Expense Summary' } }
        }
    });
}