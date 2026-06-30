// ============================================
// CONFIGURATION
// ============================================
const SERVICES = [
    { id: 'github', name: 'GitHub API', url: 'https://api.github.com/zen', checkInterval: 15000 },
    { id: 'reddit', name: 'Reddit API', url: 'https://www.reddit.com/api/v1/me.json', checkInterval: 15000 },
    { id: 'stackoverflow', name: 'Stack Overflow', url: 'https://api.stackexchange.com/2.3/sites', checkInterval: 15000 },
    { id: 'jsonplaceholder', name: 'JSONPlaceholder', url: 'https://jsonplaceholder.typicode.com/posts/1', checkInterval: 15000 },
    { id: 'httpbin', name: 'HTTPBin', url: 'https://httpbin.org/get', checkInterval: 15000 }
];

const MAX_HISTORY = 30;
const CHART_COLORS = ['#00d4aa', '#4a9eff', '#ffd93d', '#ff6b6b', '#a66cff'];

// ============================================
// STATE
// ============================================
let state = {
    services: SERVICES.map(s => ({
        ...s,
        status: 'unknown',
        responseTime: null,
        history: []
    })),
    logs: [],
    isChecking: false
};

// ============================================
// DOM REFERENCES
// ============================================
const $ = (id) => document.getElementById(id);
const serviceList = $('serviceList');
const responseChart = $('responseChart');
const ctx = responseChart.getContext('2d');
const logsList = $('logsList');
const lastUpdated = $('lastUpdated');
const totalServices = $('totalServices');
const onlineServices = $('onlineServices');
const avgResponse = $('avgResponse');
const liveIndicator = $('liveIndicator');

// ============================================
// LOGGING SYSTEM
// ============================================
function addLog(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    state.logs.unshift({ message, type, timestamp });
    if (state.logs.length > 100) state.logs.pop();
    renderLogs();
}

function renderLogs() {
    logsList.innerHTML = state.logs.map(log => `
        <div class="log-entry ${log.type}">
            <span class="timestamp">[${log.timestamp}]</span>
            ${log.message}
        </div>
    `).join('');
}

// ============================================
// SERVICE CHECKING
// ============================================
async function checkService(service) {
    const startTime = performance.now();
    try {
        const response = await fetch(service.url, {
            mode: 'cors',
            cache: 'no-cache',
            signal: AbortSignal.timeout(5000) // 5 second timeout
        });
        
        const endTime = performance.now();
        const responseTime = Math.round(endTime - startTime);
        
        // Even if it's 401/403, the server responded
        const isOnline = response.status < 500;
        
        return {
            status: isOnline ? 'online' : 'offline',
            responseTime: responseTime,
            statusCode: response.status
        };
    } catch (error) {
        return {
            status: 'offline',
            responseTime: null,
            error: error.message
        };
    }
}

async function checkAllServices() {
    if (state.isChecking) return;
    state.isChecking = true;
    liveIndicator.textContent = '● Checking...';
    liveIndicator.style.background = 'var(--accent-yellow)';
    
    addLog('🔄 Starting health check...', 'info');
    
    // Update all services to "checking" state
    state.services.forEach(s => s.status = 'checking');
    renderServices();
    
    // Check all services in parallel
    const checkPromises = state.services.map(service => checkService(service));
    const results = await Promise.allSettled(checkPromises);
    
    // Update state with results
    results.forEach((result, index) => {
        const service = state.services[index];
        if (result.status === 'fulfilled') {
            const data = result.value;
            service.status = data.status;
            service.responseTime = data.responseTime;
            
            // Add to history
            service.history.push({
                timestamp: Date.now(),
                responseTime: data.responseTime,
                status: data.status
            });
            
            // Keep only last MAX_HISTORY entries
            if (service.history.length > MAX_HISTORY) {
                service.history.shift();
            }
            
            const statusText = data.status === 'online' ? '✅ ONLINE' : '❌ OFFLINE';
            const timeText = data.responseTime ? `${data.responseTime}ms` : 'N/A';
            addLog(`${service.name}: ${statusText} (${timeText})`, data.status === 'online' ? 'success' : 'error');
        } else {
            service.status = 'offline';
            service.responseTime = null;
            addLog(`${service.name}: ❌ ERROR - ${result.reason}`, 'error');
        }
    });
    
    // Save to localStorage
    saveState();
    
    // Update UI
    renderServices();
    updateSummary();
    drawChart();
    
    const now = new Date().toLocaleTimeString();
    lastUpdated.textContent = `Last checked: ${now}`;
    liveIndicator.textContent = '● Live';
    liveIndicator.style.background = 'var(--accent-green)';
    state.isChecking = false;
    
    addLog('✅ Health check completed', 'success');
}

// ============================================
// RENDER SERVICES
// ============================================
function renderServices() {
    serviceList.innerHTML = state.services.map(service => `
        <div class="service-item" data-id="${service.id}">
            <span class="service-name">${service.name}</span>
            <div class="service-status">
                <span class="status-dot ${service.status}"></span>
                <span>${service.responseTime ? service.responseTime + 'ms' : '—'}</span>
            </div>
        </div>
    `).join('');
}

// ============================================
// UPDATE SUMMARY
// ============================================
function updateSummary() {
    const total = state.services.length;
    const online = state.services.filter(s => s.status === 'online').length;
    const avg = state.services
        .filter(s => s.responseTime !== null)
        .reduce((acc, s) => acc + s.responseTime, 0) / 
        state.services.filter(s => s.responseTime !== null).length || 0;
    
    totalServices.textContent = total;
    onlineServices.textContent = online;
    avgResponse.textContent = avg ? `${Math.round(avg)}ms` : '—';
}

// ============================================
// CHART DRAWING (Canvas)
// ============================================
function drawChart() {
    const rect = responseChart.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    
    // Set canvas size to match container
    responseChart.width = rect.width * dpr;
    responseChart.height = rect.height * dpr;
    responseChart.style.width = rect.width + 'px';
    responseChart.style.height = rect.height + 'px';
    
    ctx.scale(dpr, dpr);
    
    const width = rect.width;
    const height = rect.height;
    const padding = { top: 20, right: 20, bottom: 30, left: 50 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;
    
    // Clear
    ctx.clearRect(0, 0, width, height);
    
    // Get data points
    const allHistory = state.services.map(s => s.history);
    const maxPoints = Math.max(...allHistory.map(h => h.length));
    
    if (maxPoints === 0) {
        ctx.fillStyle = 'var(--text-muted)';
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('No data yet. Waiting for first check...', width/2, height/2);
        return;
    }
    
    // Find max response time for scaling
    let maxTime = 100;
    allHistory.forEach(history => {
        history.forEach(point => {
            if (point.responseTime && point.responseTime > maxTime) {
                maxTime = point.responseTime;
            }
        });
    });
    maxTime = Math.ceil(maxTime / 100) * 100 + 100; // Round up to nearest 100
    
    // Draw grid lines
    ctx.strokeStyle = 'var(--border-color)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
        const y = padding.top + (chartHeight / 4) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(width - padding.right, y);
        ctx.stroke();
        
        // Labels
        ctx.fillStyle = 'var(--text-muted)';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.round(maxTime - (maxTime / 4) * i)}ms`, padding.left - 8, y + 3);
    }
    
    // Draw each service's line
    state.services.forEach((service, index) => {
        const history = service.history;
        if (history.length < 2) return;
        
        const color = CHART_COLORS[index % CHART_COLORS.length];
        const points = history.map((point, i) => {
            const x = padding.left + (i / (maxPoints - 1 || 1)) * chartWidth;
            const y = padding.top + chartHeight - (point.responseTime || 0) / maxTime * chartHeight;
            return { x, y, status: point.status };
        });
        
        // Draw line
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        points.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        ctx.shadowBlur = 0;
        
        // Draw dots with status colors
        points.forEach((p) => {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
            ctx.fillStyle = p.status === 'online' ? 'var(--accent-green)' : 'var(--accent-red)';
            ctx.fill();
            ctx.strokeStyle = 'var(--bg-secondary)';
            ctx.lineWidth = 2;
            ctx.stroke();
        });
        
        // Draw label
        const lastPoint = points[points.length - 1];
        ctx.fillStyle = color;
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(service.name, lastPoint.x + 8, lastPoint.y + 3);
    });
}

// ============================================
// LOCAL STORAGE
// ============================================
function saveState() {
    try {
        const data = {
            services: state.services.map(s => ({
                id: s.id,
                history: s.history
            })),
            timestamp: Date.now()
        };
        localStorage.setItem('networkMonitorData', JSON.stringify(data));
    } catch (e) {
        // Silently fail
    }
}

function loadState() {
    try {
        const raw = localStorage.getItem('networkMonitorData');
        if (!raw) return false;
        
        const data = JSON.parse(raw);
        // Only load if data is less than 1 hour old
        if (Date.now() - data.timestamp > 3600000) return false;
        
        data.services.forEach(saved => {
            const service = state.services.find(s => s.id === saved.id);
            if (service) {
                service.history = saved.history;
                // Set current status from last history item
                if (saved.history.length > 0) {
                    const last = saved.history[saved.history.length - 1];
                    service.status = last.status;
                    service.responseTime = last.responseTime;
                }
            }
        });
        return true;
    } catch (e) {
        return false;
    }
}

// ============================================
// THEME TOGGLE
// ============================================
function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    document.querySelector('.theme-btn').textContent = newTheme === 'light' ? '☀️ Light' : '🌙 Dark';
    addLog(`🔄 Theme switched to ${newTheme} mode`, 'info');
    
    // Redraw chart with new theme
    setTimeout(drawChart, 50);
}

function loadTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    document.querySelector('.theme-btn').textContent = savedTheme === 'light' ? '☀️ Light' : '🌙 Dark';
}

// ============================================
// WINDOW HANDLING
// ============================================
let resizeTimeout;
function handleResize() {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(drawChart, 200);
}

// ============================================
// INITIALIZATION
// ============================================
async function init() {
    // Load theme
    loadTheme();
    
    // Load saved state
    const loaded = loadState();
    
    // Initial render
    renderServices();
    updateSummary();
    drawChart();
    
    if (loaded) {
        addLog('📂 Loaded saved data from localStorage', 'info');
        const now = new Date().toLocaleTimeString();
        lastUpdated.textContent = `Last checked: ${now} (cached)`;
    }
    
    // First check
    await checkAllServices();
    
    // Set up interval
    setInterval(checkAllServices, 15000);
    
    // Event listeners
    document.getElementById('refreshBtn').addEventListener('click', checkAllServices);
    document.getElementById('themeToggle').addEventListener('click', toggleTheme);
    document.getElementById('clearLogs').addEventListener('click', () => {
        state.logs = [];
        renderLogs();
        addLog('🧹 Logs cleared', 'info');
    });
    
    window.addEventListener('resize', handleResize);
    
    addLog('🚀 System initialized successfully', 'success');
}

// ============================================
// START
// ============================================
document.addEventListener('DOMContentLoaded', init);