/**
 * BigQuery Release Notes Explorer - Client Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    // State management
    let state = {
        releases: [],
        filteredReleases: [],
        searchQuery: '',
        activeFilter: 'all',
        selectedIds: new Set(),
        currentDraftTweet: '',
        modalRelease: null
    };

    // DOM Elements
    const elements = {
        refreshBtn: document.getElementById('refresh-btn'),
        refreshIcon: document.getElementById('refresh-icon'),
        searchInput: document.getElementById('search-input'),
        categoryPills: document.querySelectorAll('.category-pills .pill'),
        feedContainer: document.getElementById('feed-container'),
        loadingState: document.getElementById('loading-state'),
        emptyState: document.getElementById('empty-state'),
        resetSearchBtn: document.getElementById('reset-search-btn'),
        statusBadge: document.getElementById('status-badge'),
        statusText: document.getElementById('status-text'),
        
        // Stats
        statTotal: document.getElementById('stat-total'),
        statFeatures: document.getElementById('stat-features'),
        statAnnouncements: document.getElementById('stat-announcements'),
        statIssues: document.getElementById('stat-issues'),
        lastUpdatedTime: document.getElementById('last-updated-time'),
        
        // Modal
        tweetModal: document.getElementById('tweet-modal'),
        closeModalBtn: document.getElementById('close-modal-btn'),
        cancelTweetBtn: document.getElementById('cancel-tweet-btn'),
        submitTweetBtn: document.getElementById('submit-tweet-btn'),
        tweetTextarea: document.getElementById('tweet-textarea'),
        charCounter: document.getElementById('char-counter'),
        progressRingCircle: document.getElementById('progress-ring-indicator'),
        modalDateBadge: document.getElementById('modal-date-badge'),
        modalTypeBadge: document.getElementById('modal-type-badge')
    };

    // Constant for Twitter Char Limit
    const TWITTER_CHAR_LIMIT = 280;
    const PROGRESS_RING_CIRCUMFERENCE = 2 * Math.PI * 14; // r=14

    // Initialize Progress Ring style
    if (elements.progressRingCircle) {
        elements.progressRingCircle.style.strokeDasharray = `${PROGRESS_RING_CIRCUMFERENCE} ${PROGRESS_RING_CIRCUMFERENCE}`;
    }

    /**
     * API calls
     */
    async function fetchReleases(forceRefresh = false) {
        setLoading(true);
        try {
            const response = await fetch(`/api/releases?refresh=${forceRefresh}`);
            const result = await response.json();
            
            if (result.success) {
                state.releases = result.releases;
                
                // Update Cache Status Badge
                if (result.is_cached) {
                    elements.statusBadge.className = 'status-badge cached';
                    elements.statusText.textContent = 'Loaded from Cache';
                } else {
                    elements.statusBadge.className = 'status-badge live';
                    elements.statusText.textContent = 'Live Data Refreshed';
                    
                    // Temp status show transition
                    setTimeout(() => {
                        elements.statusBadge.className = 'status-badge cached';
                        elements.statusText.textContent = 'Cached';
                    }, 5000);
                }
                
                // Update Last Updated Timestamp
                if (result.last_updated) {
                    const date = new Date(result.last_updated);
                    elements.lastUpdatedTime.textContent = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ' + date.toLocaleDateString();
                }
                
                updateStatistics();
                applyFiltersAndRender();
            } else {
                console.error("API error:", result.error);
                alert("Failed to load release notes: " + result.error);
            }
        } catch (error) {
            console.error("Fetch error:", error);
            alert("Network error fetching release notes. Make sure server is running.");
        } finally {
            setLoading(false);
        }
    }

    /**
     * Set loading UI state
     */
    function setLoading(isLoading) {
        if (isLoading) {
            elements.loadingState.classList.remove('hidden');
            elements.feedContainer.classList.add('hidden');
            elements.emptyState.classList.add('hidden');
            elements.refreshIcon.classList.add('spinning');
            elements.refreshBtn.disabled = true;
            
            // Render Skeleton Cards
            elements.loadingState.innerHTML = `
                <div class="spinner-container">
                    <div class="spinner"></div>
                </div>
                <p>Loading updates...</p>
                <div style="width: 100%; display: flex; flex-direction: column; gap: 1rem; margin-top: 2rem;">
                    <div class="skeleton-card"></div>
                    <div class="skeleton-card"></div>
                    <div class="skeleton-card"></div>
                </div>
            `;
        } else {
            elements.loadingState.classList.add('hidden');
            elements.refreshIcon.classList.remove('spinning');
            elements.refreshBtn.disabled = false;
        }
    }

    /**
     * Calculate stats for dashboard
     */
    function updateStatistics() {
        const counts = {
            total: state.releases.length,
            Feature: 0,
            Announcement: 0,
            Issue: 0,
            Deprecated: 0,
            Others: 0
        };

        state.releases.forEach(r => {
            if (counts.hasOwnProperty(r.type)) {
                counts[r.type]++;
            } else {
                counts.Others++;
            }
        });

        // Set DOM elements
        elements.statTotal.textContent = counts.total;
        elements.statFeatures.textContent = counts.Feature;
        elements.statAnnouncements.textContent = counts.Announcement;
        elements.statIssues.textContent = counts.Issue + counts.Deprecated + counts.Others;
    }

    /**
     * Render the actual cards
     */
    function renderCards() {
        elements.feedContainer.innerHTML = '';
        
        if (state.filteredReleases.length === 0) {
            elements.feedContainer.classList.add('hidden');
            elements.emptyState.classList.remove('hidden');
            return;
        }

        elements.emptyState.classList.add('hidden');
        elements.feedContainer.classList.remove('hidden');

        state.filteredReleases.forEach((release) => {
            const card = document.createElement('article');
            card.id = `card-${release.id}`;
            card.className = `release-card category-${release.type.toLowerCase()}`;
            
            if (state.selectedIds.has(release.id)) {
                card.classList.add('selected');
            }

            // Get badge color class
            let badgeClass = 'badge-update';
            const typeLower = release.type.toLowerCase();
            if (typeLower === 'feature') badgeClass = 'badge-feature';
            else if (typeLower === 'announcement') badgeClass = 'badge-announcement';
            else if (typeLower === 'issue') badgeClass = 'badge-issue';
            else if (typeLower === 'deprecated') badgeClass = 'badge-deprecated';

            card.innerHTML = `
                <div class="release-card-header">
                    <div class="meta-group">
                        <span class="type-badge ${badgeClass}">${release.type}</span>
                        <time class="date-text" datetime="${release.raw_updated}">${release.date}</time>
                    </div>
                    <label class="card-select-label" for="select-${release.id}">
                        <input type="checkbox" id="select-${release.id}" class="card-select-input" ${state.selectedIds.has(release.id) ? 'checked' : ''}>
                        <div class="custom-checkbox">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                                <polyline points="20 6 9 17 4 12"></polyline>
                            </svg>
                        </div>
                        <span>Select</span>
                    </label>
                </div>
                <div class="release-card-body">
                    ${release.content_html}
                </div>
                <div class="release-card-actions">
                    <button class="btn btn-secondary btn-tweet tweet-btn-small" data-action="tweet" data-id="${release.id}">
                        <svg class="tweet-icon" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                            <path d="M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.935 9.935 0 0024 4.59z"/>
                        </svg>
                        <span>Tweet this update</span>
                    </button>
                </div>
            `;

            // Bind checkbox events
            const checkbox = card.querySelector(`.card-select-input`);
            checkbox.addEventListener('change', (e) => {
                if (e.target.checked) {
                    state.selectedIds.add(release.id);
                    card.classList.add('selected');
                } else {
                    state.selectedIds.delete(release.id);
                    card.classList.remove('selected');
                }
            });

            // Bind tweet button event
            const tweetBtn = card.querySelector(`[data-action="tweet"]`);
            tweetBtn.addEventListener('click', () => {
                openTweetModal(release);
            });

            elements.feedContainer.appendChild(card);
        });
    }

    /**
     * Filter & Search Implementation
     */
    function applyFiltersAndRender() {
        state.filteredReleases = state.releases.filter(release => {
            // Category check
            const matchesCategory = state.activeFilter === 'all' || 
                release.type.toLowerCase() === state.activeFilter.toLowerCase();
            
            // Search query check
            const textToSearch = `${release.type} ${release.date} ${release.content_text}`.toLowerCase();
            const matchesSearch = textToSearch.includes(state.searchQuery.toLowerCase());
            
            return matchesCategory && matchesSearch;
        });

        renderCards();
    }

    /**
     * Modal Operations
     */
    function openTweetModal(release) {
        state.modalRelease = release;
        
        // Metadata badges
        elements.modalDateBadge.textContent = release.date;
        elements.modalTypeBadge.textContent = release.type;
        elements.modalTypeBadge.className = `type-badge badge-${release.type.toLowerCase()}`;
        
        // Generate pre-populated text template
        const prefix = `BigQuery [${release.type}] (${release.date}): `;
        const suffix = ` #BigQuery #GoogleCloud`;
        const link = `\nhttps://docs.cloud.google.com/feeds/bigquery-release-notes.xml`;
        
        // Let's compute how much space we have for the content
        // In twitter intent: links are shortened to 23 chars, but here we'll count standard character limits for safety
        const placeholderLinkLength = 23; // Twitter shortened link character length
        const baseLength = prefix.length + suffix.length + 1 + placeholderLinkLength;
        const availableTextSpace = TWITTER_CHAR_LIMIT - baseLength;
        
        let bodyText = release.content_text;
        if (bodyText.length > availableTextSpace) {
            bodyText = bodyText.substring(0, availableTextSpace - 3) + '...';
        }
        
        // Full tweet string
        const prefilledText = `${prefix}${bodyText}${link}${suffix}`;
        
        elements.tweetTextarea.value = prefilledText;
        elements.tweetModal.classList.remove('hidden');
        elements.tweetTextarea.focus();
        
        // Trigger counter rendering
        updateCharCount();
    }

    function closeTweetModal() {
        elements.tweetModal.classList.add('hidden');
        state.modalRelease = null;
    }

    function updateCharCount() {
        const text = elements.tweetTextarea.value;
        const currentLength = text.length;
        
        // Calculate remaining
        const remaining = TWITTER_CHAR_LIMIT - currentLength;
        elements.charCounter.textContent = remaining;
        
        // Manage Colors based on length
        elements.charCounter.classList.remove('warning', 'danger');
        if (remaining <= 20 && remaining > 0) {
            elements.charCounter.classList.add('warning');
        } else if (remaining <= 0) {
            elements.charCounter.classList.add('danger');
        }
        
        // Update SVG Progress Circle
        const percentage = Math.min(currentLength, TWITTER_CHAR_LIMIT) / TWITTER_CHAR_LIMIT;
        const offset = PROGRESS_RING_CIRCUMFERENCE - (percentage * PROGRESS_RING_CIRCUMFERENCE);
        elements.progressRingCircle.style.strokeDashoffset = offset;
        
        // Color of progress indicator
        if (remaining <= 0) {
            elements.progressRingCircle.style.stroke = 'var(--color-issue)';
        } else if (remaining <= 20) {
            elements.progressRingCircle.style.stroke = 'var(--color-deprecated)';
        } else {
            elements.progressRingCircle.style.stroke = 'var(--primary)';
        }
        
        // Disable submit button if empty or if too long
        elements.submitTweetBtn.disabled = currentLength === 0 || remaining < 0;
    }

    function submitTweet() {
        const text = elements.tweetTextarea.value;
        if (text.length === 0 || text.length > TWITTER_CHAR_LIMIT) return;
        
        // Twitter Intent URL
        const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        
        // Open in new tab
        window.open(twitterIntentUrl, '_blank', 'width=550,height=420,toolbar=no,menubar=no,scrollbars=yes,resizable=yes');
        
        // Close modal
        closeTweetModal();
    }

    /**
     * Setup Event Listeners
     */
    
    // Refresh button
    elements.refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Search query
    let searchDebounceTimer;
    elements.searchInput.addEventListener('input', (e) => {
        clearTimeout(searchDebounceTimer);
        state.searchQuery = e.target.value;
        
        searchDebounceTimer = setTimeout(() => {
            applyFiltersAndRender();
        }, 150);
    });

    // Reset Search & Filters
    elements.resetSearchBtn.addEventListener('click', () => {
        elements.searchInput.value = '';
        state.searchQuery = '';
        
        elements.categoryPills.forEach(p => p.classList.remove('active'));
        elements.categoryPills[0].classList.add('active');
        state.activeFilter = 'all';
        
        applyFiltersAndRender();
    });

    // Category Filter Pills
    elements.categoryPills.forEach(pill => {
        pill.addEventListener('click', () => {
            elements.categoryPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            state.activeFilter = pill.getAttribute('data-filter');
            applyFiltersAndRender();
        });
    });

    // Close Modal button clicks
    elements.closeModalBtn.addEventListener('click', closeTweetModal);
    elements.cancelTweetBtn.addEventListener('click', closeTweetModal);
    
    // Close Modal on backdrop click
    elements.tweetModal.addEventListener('click', (e) => {
        if (e.target === elements.tweetModal) {
            closeTweetModal();
        }
    });

    // Textarea input event for character counting
    elements.tweetTextarea.addEventListener('input', updateCharCount);

    // Submit Tweet
    elements.submitTweetBtn.addEventListener('click', submitTweet);

    // Initialize - Fetch initial data
    fetchReleases();
});
