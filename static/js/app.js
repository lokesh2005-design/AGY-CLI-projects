// App State
let state = {
    releases: [],
    activeCategory: 'all',
    searchQuery: '',
    sortOrder: 'desc', // 'desc' = Newest first, 'asc' = Oldest first
    activeTweetRelease: null
};

// UI Elements
const el = {
    releasesGrid: document.getElementById('releases-grid'),
    loadingView: document.getElementById('loading-view'),
    emptyView: document.getElementById('empty-view'),
    searchBar: document.getElementById('search-bar'),
    filterChips: document.querySelectorAll('.chip'),
    btnRefresh: document.getElementById('btn-refresh'),
    refreshSpinner: document.getElementById('refresh-spinner'),
    refreshIcon: document.getElementById('refresh-icon'),
    btnSort: document.getElementById('btn-sort'),
    sortArrow: document.getElementById('sort-arrow'),
    
    // Stats Badges
    statTotal: document.getElementById('stat-total').querySelector('span'),
    statFeatures: document.getElementById('stat-features').querySelector('span'),
    statIssues: document.getElementById('stat-issues').querySelector('span'),
    
    // Modal Elements
    tweetModal: document.getElementById('tweet-modal'),
    modalClose: document.getElementById('modal-close'),
    btnTweetCancel: document.getElementById('btn-tweet-cancel'),
    btnTweetPost: document.getElementById('btn-tweet-post'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    charCount: document.getElementById('char-count'),
    charProgressCircle: document.getElementById('char-progress-circle'),
    charProgressWrapper: document.getElementById('char-progress-wrapper'),
    tweetPreviewText: document.getElementById('tweet-preview-text'),
    previewLinkTitle: document.getElementById('preview-link-title'),
    
    // Toast Container
    toastContainer: document.getElementById('toast-container')
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    initEventListeners();
    fetchReleases();
});

// Event Listeners Configuration
function initEventListeners() {
    // Search
    el.searchBar.addEventListener('input', (e) => {
        state.searchQuery = e.target.value.toLowerCase().trim();
        render();
    });

    // Category Filter Chips
    el.filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            el.filterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            state.activeCategory = chip.getAttribute('data-category');
            render();
        });
    });

    // Refresh Feed
    el.btnRefresh.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Sorting Toggle
    el.btnSort.addEventListener('click', () => {
        if (state.sortOrder === 'desc') {
            state.sortOrder = 'asc';
            el.btnSort.querySelector('span').textContent = 'Oldest First';
            el.sortArrow.style.transform = 'rotate(180deg)';
        } else {
            state.sortOrder = 'desc';
            el.btnSort.querySelector('span').textContent = 'Newest First';
            el.sortArrow.style.transform = 'rotate(0deg)';
        }
        render();
    });

    // Tweet Modal Textarea Sync
    el.tweetTextarea.addEventListener('input', () => {
        updateTweetComposerSync();
    });

    // Modal Close actions
    el.modalClose.addEventListener('click', closeTweetModal);
    el.btnTweetCancel.addEventListener('click', closeTweetModal);
    el.tweetModal.addEventListener('click', (e) => {
        if (e.target === el.tweetModal) closeTweetModal();
    });

    // Post to Twitter Intent Click
    el.btnTweetPost.addEventListener('click', executeTweetPost);
}

// Fetch release notes from backend
async function fetchReleases(forceRefresh = false) {
    showLoading(true);
    try {
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        const data = await response.json();
        
        if (data.success) {
            state.releases = data.releases;
            updateStatsBadges(data.releases);
            render();
            if (forceRefresh) {
                showToast(`Successfully refreshed release notes! (${data.source === 'live' ? 'fetched live' : 'cached'})`, 'success');
            }
        } else {
            showToast(`Failed to parse release notes: ${data.error}`, 'error');
            showEmptyState(true);
        }
    } catch (err) {
        showToast('Network error while loading release notes.', 'error');
        showEmptyState(true);
    } finally {
        showLoading(false);
    }
}

// Helper to show/hide loading elements
function showLoading(isLoading) {
    if (isLoading) {
        el.loadingView.classList.remove('hidden');
        el.releasesGrid.classList.add('hidden');
        el.emptyView.classList.add('hidden');
        el.refreshSpinner.classList.remove('hidden');
        el.refreshIcon.classList.add('hidden');
        el.btnRefresh.disabled = true;
    } else {
        el.loadingView.classList.add('hidden');
        el.refreshSpinner.classList.add('hidden');
        el.refreshIcon.classList.remove('hidden');
        el.btnRefresh.disabled = false;
    }
}

// Helper to show/hide empty state
function showEmptyState(show) {
    if (show) {
        el.emptyView.classList.remove('hidden');
        el.releasesGrid.classList.add('hidden');
    } else {
        el.emptyView.classList.add('hidden');
        el.releasesGrid.classList.remove('hidden');
    }
}

// Calculate and render stats metrics in header
function updateStatsBadges(releases) {
    const total = releases.length;
    const features = releases.filter(r => r.type.toLowerCase() === 'feature').length;
    const issues = releases.filter(r => r.type.toLowerCase() === 'issue').length;

    el.statTotal.textContent = total;
    el.statFeatures.textContent = features;
    el.statIssues.textContent = issues;
}

// Core rendering controller
function render() {
    let filtered = [...state.releases];

    // 1. Filter by Category
    if (state.activeCategory !== 'all') {
        filtered = filtered.filter(r => r.type.toLowerCase() === state.activeCategory);
    }

    // 2. Filter by Search Query
    if (state.searchQuery) {
        filtered = filtered.filter(r => 
            r.raw_text.toLowerCase().includes(state.searchQuery) ||
            r.type.toLowerCase().includes(state.searchQuery) ||
            r.date.toLowerCase().includes(state.searchQuery)
        );
    }

    // 3. Sort Results
    filtered.sort((a, b) => {
        const dateA = new Date(a.timestamp || a.date);
        const dateB = new Date(b.timestamp || b.date);
        return state.sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
    });

    // 4. Update DOM
    if (filtered.length === 0) {
        showEmptyState(true);
    } else {
        showEmptyState(false);
        el.releasesGrid.innerHTML = '';
        filtered.forEach(item => {
            const card = createReleaseCard(item);
            el.releasesGrid.appendChild(card);
        });
    }
}

// Generate single Release Note card element
function createReleaseCard(item) {
    const card = document.createElement('div');
    card.className = `release-card category-${item.type.toLowerCase()}`;
    card.setAttribute('data-id', item.id);

    card.innerHTML = `
        <div class="card-header">
            <div class="card-meta-left">
                <span class="category-badge">${item.type}</span>
                <span class="card-date">${item.date}</span>
            </div>
        </div>
        <div class="card-body">
            ${item.html_content}
        </div>
        <div class="card-footer">
            <button class="btn btn-card btn-copy" onclick="copyCardLink('${item.link}', this)">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                </svg>
                <span>Copy Anchor</span>
            </button>
            <button class="btn btn-card btn-primary" onclick="openTweetModal('${item.id}')">
                <svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"></path>
                </svg>
                <span>Tweet</span>
            </button>
        </div>
    `;
    return card;
}

// Copy URL to Clipboard
window.copyCardLink = function(link, button) {
    if (!link) {
        showToast('Link not available for this release note.', 'error');
        return;
    }
    navigator.clipboard.writeText(link).then(() => {
        showToast('Release anchor link copied!', 'success');
        
        // Brief button feedback
        const span = button.querySelector('span');
        const origText = span.textContent;
        span.textContent = 'Copied!';
        button.style.borderColor = 'var(--color-feature)';
        setTimeout(() => {
            span.textContent = origText;
            button.style.borderColor = '';
        }, 1500);
    }).catch(err => {
        showToast('Failed to copy to clipboard.', 'error');
    });
};

// Tweet Composer Modal Mechanics
window.openTweetModal = function(itemId) {
    const item = state.releases.find(r => r.id === itemId);
    if (!item) return;

    state.activeTweetRelease = item;

    // Craft prefilled tweet draft safely within 280-char limits
    // Format: 📢 BigQuery [Type] ([Date]): [Summary_Text] [Anchor]
    const headerPrefix = `📢 BigQuery ${item.type} (${item.date}): `;
    const linkSuffix = `\n\nDetails: ${item.link}`;
    
    const maxTextLen = 280 - headerPrefix.length - linkSuffix.length - 4; // safety margins
    let summaryText = item.raw_text;
    
    if (summaryText.length > maxTextLen) {
        summaryText = summaryText.substring(0, maxTextLen) + '...';
    }

    const defaultTweet = `${headerPrefix}${summaryText}${linkSuffix}`;
    
    // Setup modal input
    el.tweetTextarea.value = defaultTweet;
    el.previewLinkTitle.textContent = `BigQuery Release Notes - ${item.date}`;
    
    // Update live previews
    updateTweetComposerSync();

    // Toggle Visibility
    el.tweetModal.classList.add('active');
    el.tweetTextarea.focus();
};

function closeTweetModal() {
    el.tweetModal.classList.remove('active');
    state.activeTweetRelease = null;
}

// Live calculation, counter styling, and timeline preview mapping
function updateTweetComposerSync() {
    const tweetText = el.tweetTextarea.value;
    const charLen = tweetText.length;
    const maxChars = 280;
    const remaining = maxChars - charLen;

    // 1. Text character count number update
    el.charCount.textContent = charLen;
    
    // 2. Alert formatting for limit boundaries
    if (remaining < 0) {
        el.charCount.className = 'char-number error';
        el.charProgressWrapper.className = 'progress-circle-wrapper error';
        el.btnTweetPost.disabled = true;
    } else if (remaining <= 20) {
        el.charCount.className = 'char-number warning';
        el.charProgressWrapper.className = 'progress-circle-wrapper warning';
        el.btnTweetPost.disabled = false;
    } else {
        el.charCount.className = 'char-number';
        el.charProgressWrapper.className = 'progress-circle-wrapper';
        el.btnTweetPost.disabled = false;
    }

    // 3. Circle stroke progress animation (Circumference = 62.83 for r=10)
    const percentage = Math.min(charLen / maxChars, 1);
    const strokeOffset = 62.83 * (1 - percentage);
    el.charProgressCircle.style.strokeDashoffset = strokeOffset;

    // 4. Update the X timeline mockup preview text
    // We can color URLs and tags for premium visual fidelity
    let formattedPreview = escapeHTML(tweetText)
        .replace(/(\bhttps?:\/\/[-A-Z0-9+&@#\/%?=~_|!:,.;]*[-A-Z0-9+&@#\/%=~_|])/ig, '<span style="color: #1d9bf0;">$1</span>')
        .replace(/(^|\s)(#[a-z\d-_]+)/ig, '$1<span style="color: #1d9bf0;">$2</span>')
        .replace(/(^|\s)(@[a-z\d-_]+)/ig, '$1<span style="color: #1d9bf0;">$2</span>');
    
    el.tweetPreviewText.innerHTML = formattedPreview;
}

// Redirect intent to X/Twitter with custom status
function executeTweetPost() {
    const tweetText = el.tweetTextarea.value;
    if (!tweetText.trim()) return;

    if (tweetText.length > 280) {
        showToast('Tweet content exceeds the 280 character limit!', 'error');
        return;
    }

    const shareUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    
    showToast('Redirecting to X (Twitter)...', 'success');
    
    setTimeout(() => {
        window.open(shareUrl, '_blank');
        closeTweetModal();
    }, 800);
}

// HTML escape helper
function escapeHTML(text) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Beautiful Custom Toast notification alert builder
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    const icon = type === 'success' 
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" /></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>`;

    toast.innerHTML = `
        ${icon}
        <span>${message}</span>
    `;
    
    el.toastContainer.appendChild(toast);
    
    // Trigger transition
    setTimeout(() => toast.classList.add('show'), 50);
    
    // Destroy element
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}
