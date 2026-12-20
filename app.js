/**
 * ระบบบันทึก ดูคะแนน และพิมพ์รายงานพฤติกรรมนักเรียน — โรงเรียนราชานุเคราะห์ (v2-gemini)
 * Frontend Application Logic (Vanilla JS — ไม่ต้องใช้ Build Tools)
 * รองรับ: โหมดผู้ปกครอง, แดชบอร์ดครู, บันทึกพฤติกรรมรายคน/หลายคนพร้อมแนบรูป,
 *        สรุปรายงานช่วงเย็นคัดลอกส่ง LINE / บันทึกภาพ PNG, และพิมพ์ใบรายงาน A4
 */
(function () {
  'use strict';

  const CONFIG = Object.assign(
    {
      API_URL: '',
      DISTRICT_PORTAL_URL: '',
      PUBLIC_APP_URL: '',
      SCHOOL_NAME: 'โรงเรียนราชานุเคราะห์',
      SCHOOL_SUBTITLE: 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษาพะเยา เขต 2',
      REPORT_TITLE: 'รายงานคะแนนและประวัติพฤติกรรมนักเรียนรายบุคคล',
      SCHOOL_LOGO_URL: 'logo.png',
      BASE_SCORE: 100,
      SCORE_THRESHOLDS: { NORMAL: 80, WARNING: 60 },
      PUBLIC_SHOW_PHOTOS: true,
      PUBLIC_SHOW_TEACHER_NAME: true,
      GRADE_ORDER: ['อ.2', 'อ.3', 'ป.1', 'ป.2', 'ป.3', 'ป.4', 'ป.5', 'ป.6', 'ม.1', 'ม.2', 'ม.3']
    },
    window.APP_CONFIG || {}
  );

  const IS_MOCK_MODE = !String(CONFIG.API_URL || '').trim();
  const SESSION_STORAGE_KEY = 'rachanukhro_behavior_session_v2';

  const THAI_MONTHS_SHORT = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];

  const THAI_MONTHS_FULL = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];

  // =========================================================================
  // Application State
  // =========================================================================
  const state = {
    session: null,
    publicReport: null,
    publicFilter: 'all',

    dashboardStudents: [],
    dashboardRecordsByStudent: new Map(),
    allRecords: [],
    dropdowns: { demerit: [], merit: [] },
    filteredStudents: [],
    selectedStudentIds: new Set(),
    sortScoreDir: 'none',

    activeProfileStudentId: null,
    profileFilterType: 'all',
    profileDateStart: '',
    profileDateEnd: '',

    // Record Modal state
    recType: 'demerit',
    recSelectedIds: new Set(),
    recPhotoBase64: '',
    recPhotoName: '',

    // Daily Report state
    reportGrade: 'all',

    toastTimer: null
  };

  // =========================================================================
  // DOM References
  // =========================================================================
  const el = {
    mockBanner: document.getElementById('mock-banner'),
    mockSampleChips: document.getElementById('mock-sample-chips'),
    mockLoginHint: document.getElementById('mock-login-hint'),
    headerSchoolName: document.getElementById('header-school-name'),
    headerSchoolLogo: document.getElementById('header-school-logo'),
    footerText: document.getElementById('footer-text'),
    toast: document.getElementById('toast'),

    teacherNav: document.getElementById('teacher-nav'),
    teacherAvatar: document.getElementById('teacher-avatar'),
    teacherAvatarFallback: document.getElementById('teacher-avatar-fallback'),
    teacherDisplayName: document.getElementById('teacher-display-name'),
    btnDistrictPortal: document.getElementById('btn-district-portal'),
    btnRefreshDashboard: document.getElementById('btn-refresh-dashboard'),
    btnLogout: document.getElementById('btn-logout'),

    homeSection: document.getElementById('home-section'),
    teacherDashboardSection: document.getElementById('teacher-dashboard-section'),
    teacherProfileSection: document.getElementById('teacher-profile-section'),

    tabs: Array.from(document.querySelectorAll('[role="tab"]')),
    panelPublic: document.getElementById('panel-public'),
    panelTeacher: document.getElementById('panel-teacher'),

    // Public
    publicSearchForm: document.getElementById('public-search-form'),
    publicStudentIdInput: document.getElementById('public-student-id'),
    publicError: document.getElementById('public-error'),
    publicResult: document.getElementById('public-result'),
    pubStudentName: document.getElementById('pub-student-name'),
    pubStudentId: document.getElementById('pub-student-id'),
    pubStudentGrade: document.getElementById('pub-student-grade'),
    pubStatusBadge: document.getElementById('pub-status-badge'),
    pubScoreBase: document.getElementById('pub-score-base'),
    pubScoreMerit: document.getElementById('pub-score-merit'),
    pubScoreDemerit: document.getElementById('pub-score-demerit'),
    pubScoreNet: document.getElementById('pub-score-net'),
    pubScoreNetCard: document.getElementById('pub-score-net-card'),
    pubRecordCount: document.getElementById('pub-record-count'),
    pubThTeacher: document.getElementById('pub-th-teacher'),
    pubThPhoto: document.getElementById('pub-th-photo'),
    pubHistoryTbody: document.getElementById('pub-history-tbody'),
    btnPublicPrint: document.getElementById('btn-public-print'),

    // Login
    teacherLoginForm: document.getElementById('teacher-login-form'),
    loginUsername: document.getElementById('login-username'),
    loginPassword: document.getElementById('login-password'),
    loginError: document.getElementById('login-error'),

    // Dashboard
    btnOpenRecordModal: document.getElementById('btn-open-record-modal'),
    btnOpenDailyReport: document.getElementById('btn-open-daily-report'),
    statTotal: document.getElementById('stat-total'),
    statNormal: document.getElementById('stat-normal'),
    statWarning: document.getElementById('stat-warning'),
    statCritical: document.getElementById('stat-critical'),
    dashSearch: document.getElementById('dash-search'),
    dashGrade: document.getElementById('dash-grade'),
    dashStatus: document.getElementById('dash-status'),
    dashOnlyWithRecords: document.getElementById('dash-only-with-records'),
    dashResultCount: document.getElementById('dash-result-count'),
    btnRecordSelected: document.getElementById('btn-record-selected'),
    recordSelectedCount: document.getElementById('record-selected-count'),
    btnPrintSelected: document.getElementById('btn-print-selected'),
    btnPrintFiltered: document.getElementById('btn-print-filtered'),
    selectedCount: document.getElementById('selected-count'),
    filteredCount: document.getElementById('filtered-count'),
    dashSelectAll: document.getElementById('dash-select-all'),
    thSortScore: document.getElementById('th-sort-score'),
    btnSortScore: document.getElementById('btn-sort-score'),
    sortIndicator: document.getElementById('sort-indicator'),
    dashStudentsTbody: document.getElementById('dash-students-tbody'),

    // Profile
    btnBackDashboard: document.getElementById('btn-back-dashboard'),
    btnProfileRecord: document.getElementById('btn-profile-record'),
    btnProfilePrint: document.getElementById('btn-profile-print'),
    profStudentName: document.getElementById('prof-student-name'),
    profStudentId: document.getElementById('prof-student-id'),
    profStudentGrade: document.getElementById('prof-student-grade'),
    profStatusBadge: document.getElementById('prof-status-badge'),
    profScoreBase: document.getElementById('prof-score-base'),
    profScoreMerit: document.getElementById('prof-score-merit'),
    profScoreDemerit: document.getElementById('prof-score-demerit'),
    profScoreNet: document.getElementById('prof-score-net'),
    profScoreNetCard: document.getElementById('prof-score-net-card'),
    profRecordCount: document.getElementById('prof-record-count'),
    profDateStart: document.getElementById('prof-date-start'),
    profDateEnd: document.getElementById('prof-date-end'),
    btnProfResetFilter: document.getElementById('btn-prof-reset-filter'),
    profHistoryTbody: document.getElementById('prof-history-tbody'),

    // Record Modal
    recordModal: document.getElementById('record-modal'),
    recordBehaviorForm: document.getElementById('record-behavior-form'),
    recTeacherName: document.getElementById('rec-teacher-name'),
    recSelectedCount: document.getElementById('rec-selected-count'),
    recSelectedChips: document.getElementById('rec-selected-chips'),
    recGradeFilter: document.getElementById('rec-grade-filter'),
    recStudentSearch: document.getElementById('rec-student-search'),
    recStudentList: document.getElementById('rec-student-list'),
    btnRecSelectVisible: document.getElementById('btn-rec-select-visible'),
    btnRecClearStudents: document.getElementById('btn-rec-clear-students'),
    recBehaviorSelect: document.getElementById('rec-behavior-select'),
    recCustomTitleWrap: document.getElementById('rec-custom-title-wrap'),
    recCustomTitle: document.getElementById('rec-custom-title'),
    recPoints: document.getElementById('rec-points'),
    recPointsSignLabel: document.getElementById('rec-points-sign-label'),
    recPointsPreview: document.getElementById('rec-points-preview'),
    recDatetime: document.getElementById('rec-datetime'),
    recDetail: document.getElementById('rec-detail'),
    recPhotoInput: document.getElementById('rec-photo-input'),
    btnRecClearPhoto: document.getElementById('btn-rec-clear-photo'),
    recPhotoPreviewWrap: document.getElementById('rec-photo-preview-wrap'),
    recPhotoPreview: document.getElementById('rec-photo-preview'),
    recPhotoMeta: document.getElementById('rec-photo-meta'),
    recFormError: document.getElementById('rec-form-error'),
    btnRecCancel: document.getElementById('btn-rec-cancel'),
    btnRecSubmit: document.getElementById('btn-rec-submit'),

    // Daily Report Modal
    dailyReportModal: document.getElementById('daily-report-modal'),
    reportDate: document.getElementById('report-date'),
    reportGradeBtns: document.getElementById('report-grade-btns'),
    reportOptNames: document.getElementById('report-opt-names'),
    reportOptWatchlist: document.getElementById('report-opt-watchlist'),
    reportOptLink: document.getElementById('report-opt-link'),
    repStatTotal: document.getElementById('rep-stat-total'),
    repStatMerit: document.getElementById('rep-stat-merit'),
    repStatDemerit: document.getElementById('rep-stat-demerit'),
    dailyReportTextarea: document.getElementById('daily-report-textarea'),
    btnCopyDailyReport: document.getElementById('btn-copy-daily-report'),
    btnDownloadReportPng: document.getElementById('btn-download-report-png'),

    // Loading & Photo Modal & Print
    loadingOverlay: document.getElementById('loading-overlay'),
    loadingText: document.getElementById('loading-text'),
    photoModal: document.getElementById('photo-modal'),
    photoModalTitle: document.getElementById('photo-modal-title'),
    photoModalImg: document.getElementById('photo-modal-img'),
    photoModalCaption: document.getElementById('photo-modal-caption'),
    photoModalLink: document.getElementById('photo-modal-link'),
    printArea: document.getElementById('print-area')
  };

  // =========================================================================
  // Initialization
  // =========================================================================
  function init() {
    applySchoolConfig();
    setupDialogLightDismissFallback();
    bindEvents();

    if (IS_MOCK_MODE) {
      el.mockBanner.hidden = false;
      el.mockSampleChips.hidden = false;
      el.mockLoginHint.hidden = false;
    }

    const saved = loadSession();
    if (saved && saved.token) {
      state.session = saved;
      enterTeacherMode();
    } else {
      showView('home');
    }
  }

  function applySchoolConfig() {
    const fullSchool = CONFIG.SCHOOL_SUBTITLE
      ? CONFIG.SCHOOL_NAME + ' ' + CONFIG.SCHOOL_SUBTITLE
      : CONFIG.SCHOOL_NAME;
    el.headerSchoolName.textContent = fullSchool;
    el.footerText.textContent = 'ระบบบันทึกและรายงานพฤติกรรมนักเรียน — ' + CONFIG.SCHOOL_NAME;

    if (el.headerSchoolLogo) {
      const logoUrl = String(CONFIG.SCHOOL_LOGO_URL || '').trim();
      if (logoUrl) {
        el.headerSchoolLogo.src = logoUrl;
        el.headerSchoolLogo.alt = 'ตรา' + CONFIG.SCHOOL_NAME;
        el.headerSchoolLogo.parentElement.hidden = false;
      } else {
        el.headerSchoolLogo.parentElement.hidden = true;
      }
    }

    if (el.btnDistrictPortal) {
      const portalUrl = String(CONFIG.DISTRICT_PORTAL_URL || '').trim();
      if (isSafeUrl(portalUrl)) {
        el.btnDistrictPortal.href = portalUrl;
        el.btnDistrictPortal.hidden = false;
      } else {
        el.btnDistrictPortal.hidden = true;
      }
    }

    el.pubThTeacher.hidden = !CONFIG.PUBLIC_SHOW_TEACHER_NAME;
    el.pubThPhoto.hidden = !CONFIG.PUBLIC_SHOW_PHOTOS;
    if (el.btnPublicPrint) {
      el.btnPublicPrint.hidden = !CONFIG.PUBLIC_ALLOW_PRINT;
    }
  }

  function bindEvents() {
    // Tabs
    el.tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () {
        selectTab(tab.dataset.tab);
      });
      tab.addEventListener('keydown', function (e) {
        let nextIndex = null;
        if (e.key === 'ArrowRight') nextIndex = (index + 1) % el.tabs.length;
        else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + el.tabs.length) % el.tabs.length;
        else if (e.key === 'Home') nextIndex = 0;
        else if (e.key === 'End') nextIndex = el.tabs.length - 1;
        if (nextIndex !== null) {
          e.preventDefault();
          const nextTab = el.tabs[nextIndex];
          nextTab.focus();
          selectTab(nextTab.dataset.tab);
        }
      });
    });

    // Public search
    el.publicSearchForm.addEventListener('submit', function (e) {
      e.preventDefault();
      handlePublicSearch(el.publicStudentIdInput.value);
    });

    document.querySelectorAll('[data-sample-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.dataset.sampleId;
        el.publicStudentIdInput.value = id;
        handlePublicSearch(id);
      });
    });

    document.querySelectorAll('[data-pub-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.publicFilter = btn.dataset.pubFilter;
        document.querySelectorAll('[data-pub-filter]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        renderPublicHistoryTable();
      });
    });

    el.btnPublicPrint.addEventListener('click', function () {
      if (!state.publicReport) return;
      const filteredRecords = filterRecordsByType(state.publicReport.records, state.publicFilter);
      const dateRangeLabel = state.publicFilter === 'all'
        ? 'ทั้งหมด'
        : (state.publicFilter === 'merit' ? 'เฉพาะรายการความดี' : 'เฉพาะรายการความผิด');

      printReports([
        { student: state.publicReport.student, records: filteredRecords, dateRangeLabel: dateRangeLabel }
      ], {
        showPhotos: Boolean(CONFIG.PUBLIC_SHOW_PHOTOS),
        showTeacherName: Boolean(CONFIG.PUBLIC_SHOW_TEACHER_NAME)
      });
    });

    // Teacher Login & Header
    el.teacherLoginForm.addEventListener('submit', function (e) {
      e.preventDefault();
      handleTeacherLogin();
    });
    el.btnLogout.addEventListener('click', handleLogout);
    el.btnRefreshDashboard.addEventListener('click', function () {
      loadDashboardData(true);
    });

    // Dashboard Actions (v2-gemini)
    el.btnOpenRecordModal.addEventListener('click', function () {
      openRecordModal([]);
    });
    el.btnRecordSelected.addEventListener('click', function () {
      openRecordModal(Array.from(state.selectedStudentIds));
    });
    el.btnProfileRecord.addEventListener('click', function () {
      if (state.activeProfileStudentId) {
        openRecordModal([state.activeProfileStudentId]);
      }
    });
    el.btnOpenDailyReport.addEventListener('click', openDailyReportModal);

    // Dashboard Filters & Sort
    el.dashSearch.addEventListener('input', applyDashboardFilters);
    el.dashGrade.addEventListener('change', applyDashboardFilters);
    el.dashStatus.addEventListener('change', applyDashboardFilters);
    el.dashOnlyWithRecords.addEventListener('change', applyDashboardFilters);
    el.btnSortScore.addEventListener('click', toggleScoreSort);

    el.dashSelectAll.addEventListener('change', function () {
      const checked = el.dashSelectAll.checked;
      state.filteredStudents.forEach(function (s) {
        if (checked) state.selectedStudentIds.add(s.studentId);
        else state.selectedStudentIds.delete(s.studentId);
      });
      renderDashboardTable();
    });

    el.btnPrintSelected.addEventListener('click', function () {
      const selectedStudents = state.dashboardStudents.filter(function (s) {
        return state.selectedStudentIds.has(s.studentId);
      });
      if (!selectedStudents.length) return;
      printTeacherBatch(selectedStudents);
    });

    el.btnPrintFiltered.addEventListener('click', function () {
      if (!state.filteredStudents.length) return;
      printTeacherBatch(state.filteredStudents);
    });

    // Teacher Profile
    el.btnBackDashboard.addEventListener('click', function () {
      state.activeProfileStudentId = null;
      showView('dashboard');
    });
    el.profDateStart.addEventListener('change', function () {
      state.profileDateStart = el.profDateStart.value;
      renderProfileHistoryTable();
    });
    el.profDateEnd.addEventListener('change', function () {
      state.profileDateEnd = el.profDateEnd.value;
      renderProfileHistoryTable();
    });
    document.querySelectorAll('[data-prof-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.profileFilterType = btn.dataset.profFilter;
        document.querySelectorAll('[data-prof-filter]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        renderProfileHistoryTable();
      });
    });
    el.btnProfResetFilter.addEventListener('click', function () {
      state.profileFilterType = 'all';
      state.profileDateStart = '';
      state.profileDateEnd = '';
      el.profDateStart.value = '';
      el.profDateEnd.value = '';
      document.querySelectorAll('[data-prof-filter]').forEach(function (b) {
        b.classList.toggle('active', b.dataset.profFilter === 'all');
      });
      renderProfileHistoryTable();
    });
    el.btnProfilePrint.addEventListener('click', function () {
      const student = state.dashboardStudents.find(function (s) {
        return s.studentId === state.activeProfileStudentId;
      });
      if (!student) return;
      const records = getFilteredProfileRecords();
      const rangeLabel = formatDateRangeLabel(state.profileDateStart, state.profileDateEnd, state.profileFilterType);
      printReports([
        { student: student, records: records, dateRangeLabel: rangeLabel }
      ], {
        showTeacherName: true
      });
    });

    // Record Modal Events
    document.querySelectorAll('[data-rec-type]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setRecordType(btn.dataset.recType);
      });
    });
    el.recGradeFilter.addEventListener('change', renderRecordStudentPicker);
    el.recStudentSearch.addEventListener('input', renderRecordStudentPicker);
    el.btnRecSelectVisible.addEventListener('click', selectVisibleStudentsInPicker);
    el.btnRecClearStudents.addEventListener('click', function () {
      state.recSelectedIds.clear();
      renderRecordSelectedChips();
      renderRecordStudentPicker();
    });
    el.recBehaviorSelect.addEventListener('change', handleBehaviorDropdownChange);
    el.recPoints.addEventListener('input', updateRecordPointsPreview);
    el.recPhotoInput.addEventListener('change', handlePhotoFileSelect);
    el.btnRecClearPhoto.addEventListener('click', clearRecordPhoto);
    el.btnRecCancel.addEventListener('click', function () {
      el.recordModal.close();
    });
    el.recordBehaviorForm.addEventListener('submit', function (e) {
      e.preventDefault();
      handleSubmitBehaviorRecord();
    });

    // Daily Report Modal Events
    el.reportDate.addEventListener('change', generateDailyReportContent);
    el.reportOptNames.addEventListener('change', generateDailyReportContent);
    el.reportOptWatchlist.addEventListener('change', generateDailyReportContent);
    el.reportOptLink.addEventListener('change', generateDailyReportContent);
    document.querySelectorAll('[data-quick-date]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyQuickReportDate(btn.dataset.quickDate);
      });
    });
    el.btnCopyDailyReport.addEventListener('click', copyDailyReportText);
    el.btnDownloadReportPng.addEventListener('click', downloadDailyReportPng);

    // Lightbox delegation
    document.addEventListener('click', function (e) {
      const photoBtn = e.target.closest('[data-photo-url]');
      if (photoBtn) {
        openPhotoModal(
          photoBtn.dataset.photoUrl,
          photoBtn.dataset.photoTitle || 'รูปภาพหลักฐาน',
          photoBtn.dataset.photoCaption || ''
        );
      }
    });
  }

  // =========================================================================
  // View, Tab & Toast Helpers
  // =========================================================================
  function selectTab(tabName) {
    el.tabs.forEach(function (tab) {
      const isSelected = tab.dataset.tab === tabName;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
    });
    el.panelPublic.hidden = tabName !== 'public';
    el.panelTeacher.hidden = tabName !== 'teacher';
  }

  function showView(viewName) {
    el.homeSection.hidden = viewName !== 'home';
    el.teacherDashboardSection.hidden = viewName !== 'dashboard';
    el.teacherProfileSection.hidden = viewName !== 'profile';
    el.teacherNav.hidden = viewName === 'home';
  }

  function setLoading(isLoading, message) {
    el.loadingText.textContent = message || 'กำลังโหลดข้อมูล...';
    el.loadingOverlay.hidden = !isLoading;
  }

  function showToast(message, variant) {
    if (state.toastTimer) clearTimeout(state.toastTimer);
    el.toast.textContent = message;
    el.toast.className = 'toast no-print' + (variant ? ' toast-' + variant : '');
    el.toast.hidden = false;
    state.toastTimer = setTimeout(function () {
      el.toast.hidden = true;
    }, 3200);
  }

  // =========================================================================
  // API Client
  // =========================================================================
  async function apiRequest(action, payload) {
    if (IS_MOCK_MODE) {
      await delay(200);
      return mockApiHandler(action, payload || {});
    }

    const body = Object.assign({ action: action }, payload || {});
    const response = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      throw new Error('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ (HTTP ' + response.status + ')');
    }
    return await response.json();
  }

  // =========================================================================
  // Section 1: Public Mode
  // =========================================================================
  async function handlePublicSearch(rawStudentId) {
    const studentId = String(rawStudentId || '').trim();
    el.publicError.hidden = true;

    if (!studentId) {
      showError(el.publicError, 'กรุณากรอกรหัสประจำตัวนักเรียน');
      el.publicResult.hidden = true;
      return;
    }

    setLoading(true, 'กำลังค้นหาข้อมูลคะแนนพฤติกรรม...');
    try {
      const res = await apiRequest('getPublicStudentReport', { studentId: studentId });
      if (!res || !res.ok) {
        showError(el.publicError, (res && res.message) || 'ไม่พบข้อมูลรหัสประจำตัวนี้');
        el.publicResult.hidden = true;
        return;
      }

      state.publicReport = {
        student: res.student,
        records: Array.isArray(res.records) ? res.records : []
      };
      state.publicFilter = 'all';

      document.querySelectorAll('[data-pub-filter]').forEach(function (b) {
        b.classList.toggle('active', b.dataset.pubFilter === 'all');
      });

      renderPublicResult();
      el.publicResult.hidden = false;
    } catch (err) {
      showError(el.publicError, 'เกิดข้อผิดพลาดในการเชื่อมต่อ: ' + err.message);
      el.publicResult.hidden = true;
    } finally {
      setLoading(false);
    }
  }

  function renderPublicResult() {
    if (!state.publicReport) return;
    const s = state.publicReport.student;
    const statusInfo = getStatusMeta(s.netScore);

    el.pubStudentName.textContent = s.fullName || '-';
    el.pubStudentId.textContent = s.studentId || '-';
    el.pubStudentGrade.textContent = formatGradeRoom(s.grade, s.room);
    el.pubStatusBadge.textContent = statusInfo.label;
    el.pubStatusBadge.className = 'status-badge ' + statusInfo.className;

    el.pubScoreBase.textContent = String(s.baseScore ?? CONFIG.BASE_SCORE);
    el.pubScoreMerit.textContent = formatSignedPoints(s.meritPoints, true);
    el.pubScoreDemerit.textContent = String(s.demeritPoints || 0);
    el.pubScoreNet.textContent = String(s.netScore);
    el.pubScoreNetCard.className = 'score-card score-card-net ' + statusInfo.className;

    renderPublicHistoryTable();
  }

  function renderPublicHistoryTable() {
    if (!state.publicReport) return;
    const filtered = filterRecordsByType(state.publicReport.records, state.publicFilter);
    el.pubRecordCount.textContent = 'แสดง ' + filtered.length + ' รายการ (จากทั้งหมด ' + state.publicReport.records.length + ' รายการ)';

    const showTeacher = Boolean(CONFIG.PUBLIC_SHOW_TEACHER_NAME);
    const showPhotos = Boolean(CONFIG.PUBLIC_SHOW_PHOTOS);
    const colSpan = 4 + (showTeacher ? 1 : 0) + (showPhotos ? 1 : 0);

    if (!filtered.length) {
      el.pubHistoryTbody.innerHTML =
        '<tr><td colspan="' + colSpan + '" class="empty-cell">ไม่พบรายการบันทึกพฤติกรรมในหมวดนี้</td></tr>';
      return;
    }

    el.pubHistoryTbody.innerHTML = filtered
      .map(function (rec) {
        return renderHistoryRowHtml(rec, state.publicReport.student.fullName, showTeacher, showPhotos);
      })
      .join('');
  }

  // =========================================================================
  // Section 2: Teacher Auth & Dashboard
  // =========================================================================
  async function handleTeacherLogin() {
    el.loginError.hidden = true;
    const username = el.loginUsername.value.trim();
    const password = el.loginPassword.value.trim();

    if (!username || !password) {
      showError(el.loginError, 'กรุณากรอกชื่อผู้ใช้และรหัสผ่านให้ครบถ้วน');
      return;
    }

    setLoading(true, 'กำลังตรวจสอบสิทธิ์ผู้ใช้งาน...');
    try {
      const res = await apiRequest('login', { username: username, password: password });
      if (!res || !res.ok || !res.token) {
        showError(el.loginError, (res && res.message) || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
        return;
      }

      const resolvedUsername = String(res.username || username).trim();
      state.session = {
        token: res.token,
        username: resolvedUsername,
        displayName: res.displayName || resolvedUsername,
        img: res.img || '',
        isAdmin: typeof res.isAdmin === 'boolean' ? res.isAdmin : checkIsAdminUsername(resolvedUsername)
      };
      saveSession(state.session);
      el.loginPassword.value = '';
      await enterTeacherMode();
    } catch (err) {
      showError(el.loginError, 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ: ' + err.message);
    } finally {
      setLoading(false);
    }
  }

  function checkIsAdminUsername(username) {
    const list = Array.isArray(CONFIG.ADMIN_USERNAMES) ? CONFIG.ADMIN_USERNAMES : ['admin'];
    const target = String(username || '').trim().toLowerCase();
    if (!target) return false;
    return list.some(function (u) { return String(u || '').trim().toLowerCase() === target; });
  }

  function isAdminSession() {
    if (!state.session) return false;
    if (typeof state.session.isAdmin === 'boolean') return state.session.isAdmin;
    return checkIsAdminUsername(state.session.username);
  }

  async function enterTeacherMode() {
    renderTeacherHeader();
    showView('dashboard');
    await loadDashboardData(false);
  }

  function renderTeacherHeader() {
    if (!state.session) return;
    const name = state.session.displayName || 'ครูผู้ดูแล';
    const isAdmin = isAdminSession();
    el.teacherDisplayName.textContent = name;

    const roleEl = document.querySelector('.teacher-role');
    if (roleEl) { roleEl.textContent = isAdmin ? 'แอดมิน / ผู้ดูแลระบบ' : 'ครูผู้บันทึก'; }

    if (el.btnPrintSelected) el.btnPrintSelected.hidden = !isAdmin;
    if (el.btnPrintFiltered) el.btnPrintFiltered.hidden = !isAdmin;
    if (el.btnProfilePrint) el.btnProfilePrint.hidden = !isAdmin;

    if (isSafeUrl(state.session.img)) {
      el.teacherAvatar.src = state.session.img;
      el.teacherAvatar.alt = name;
      el.teacherAvatar.hidden = false;
      el.teacherAvatarFallback.hidden = true;
    } else {
      el.teacherAvatar.hidden = true;
      el.teacherAvatarFallback.textContent = name.charAt(0) || 'ค';
      el.teacherAvatarFallback.hidden = false;
    }
  }

  async function handleLogout() {
    const token = state.session && state.session.token;
    clearSession();
    state.session = null;
    state.dashboardStudents = [];
    state.dashboardRecordsByStudent.clear();
    state.allRecords = [];
    state.selectedStudentIds.clear();
    state.activeProfileStudentId = null;

    if (token && !IS_MOCK_MODE) {
      apiRequest('logout', { token: token }).catch(function () {});
    }
    showView('home');
    selectTab('public');
  }

  async function loadDashboardData(isRefresh) {
    if (!state.session || !state.session.token) {
      handleLogout();
      return;
    }

    setLoading(true, isRefresh ? 'กำลังอัปเดตข้อมูลล่าสุด...' : 'กำลังโหลดข้อมูลนักเรียนทั้งโรงเรียน...');
    try {
      const res = await apiRequest('getDashboardData', { token: state.session.token });
      if (!res || !res.ok) {
        if (res && res.code === 'UNAUTHORIZED') {
          showToast(res.message || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่', 'error');
          handleLogout();
          selectTab('teacher');
          return;
        }
        throw new Error((res && res.message) || 'ไม่สามารถโหลดข้อมูลแดชบอร์ดได้');
      }

      state.dashboardStudents = Array.isArray(res.students) ? res.students : [];
      state.allRecords = Array.isArray(res.records) ? res.records : [];
      if (res.dropdowns) {
        state.dropdowns = {
          demerit: Array.isArray(res.dropdowns.demerit) ? res.dropdowns.demerit : [],
          merit: Array.isArray(res.dropdowns.merit) ? res.dropdowns.merit : []
        };
      }

      rebuildRecordsMap();
      populateGradeFilter();
      renderOverviewStats();
      applyDashboardFilters();
      if (isRefresh) showToast('อัปเดตข้อมูลล่าสุดแล้ว', 'success');
    } catch (err) {
      showToast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  function rebuildRecordsMap() {
    state.dashboardRecordsByStudent = new Map();
    state.allRecords.forEach(function (rec) {
      const sid = String(rec.studentId || '').trim();
      if (!sid) return;
      if (!state.dashboardRecordsByStudent.has(sid)) {
        state.dashboardRecordsByStudent.set(sid, []);
      }
      state.dashboardRecordsByStudent.get(sid).push(rec);
    });
    state.dashboardRecordsByStudent.forEach(function (list) {
      list.sort(function (a, b) {
        return (b.timestamp || 0) - (a.timestamp || 0);
      });
    });
  }

  function recalculateStudentSummaryInPlace(studentId) {
    const student = state.dashboardStudents.find(function (s) {
      return s.studentId === studentId;
    });
    if (!student) return;
    const recs = state.dashboardRecordsByStudent.get(studentId) || [];
    let merit = 0;
    let demerit = 0;
    recs.forEach(function (r) {
      if (r.points > 0) merit += r.points;
      else if (r.points < 0) demerit += r.points;
    });
    student.meritPoints = merit;
    student.demeritPoints = demerit;
    student.netScore = (student.baseScore ?? CONFIG.BASE_SCORE) + merit + demerit;
    student.recordCount = recs.length;
    student.status = getStatusMeta(student.netScore).key;
  }

  function getSortedGrades() {
    const gradeSet = new Set();
    state.dashboardStudents.forEach(function (s) {
      if (s.grade) gradeSet.add(s.grade);
    });
    return Array.from(gradeSet).sort(function (a, b) {
      const ia = CONFIG.GRADE_ORDER.indexOf(a);
      const ib = CONFIG.GRADE_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, 'th');
    });
  }

  function populateGradeFilter() {
    const prevValue = el.dashGrade.value || 'all';
    const grades = getSortedGrades();
    const optionsHtml =
      '<option value="all">ทุกระดับชั้น</option>' +
      grades.map(function (g) {
        return '<option value="' + escapeHtml(g) + '">' + escapeHtml(g) + '</option>';
      }).join('');

    el.dashGrade.innerHTML = optionsHtml;
    syncRecordGradeFilterOptions();

    if (prevValue === 'all' || grades.indexOf(prevValue) !== -1) {
      el.dashGrade.value = prevValue;
    }
  }

  function syncRecordGradeFilterOptions(preferredValue) {
    const grades = getSortedGrades();
    const selectedCount = state.recSelectedIds ? state.recSelectedIds.size : 0;
    const prevValue = preferredValue !== undefined ? preferredValue : (el.recGradeFilter.value || 'all');

    let optionsHtml = '';
    if (selectedCount > 0) {
      optionsHtml += '<option value="__selected__">นักเรียนที่เลือก (' + selectedCount + ' คน)</option>';
    }
    optionsHtml += '<option value="all">ทุกระดับชั้น</option>';
    optionsHtml += grades.map(function (g) {
      return '<option value="' + escapeHtml(g) + '">' + escapeHtml(g) + '</option>';
    }).join('');

    el.recGradeFilter.innerHTML = optionsHtml;

    let nextValue = prevValue;
    if (nextValue === '__selected__' && selectedCount === 0) {
      nextValue = 'all';
    } else if (nextValue !== '__selected__' && nextValue !== 'all' && grades.indexOf(nextValue) === -1) {
      nextValue = 'all';
    }
    el.recGradeFilter.value = nextValue;
    return nextValue !== prevValue;
  }

  function renderOverviewStats() {
    let normal = 0, warning = 0, critical = 0;
    state.dashboardStudents.forEach(function (s) {
      const st = getStatusMeta(s.netScore).key;
      if (st === 'normal') normal++;
      else if (st === 'warning') warning++;
      else critical++;
    });

    el.statTotal.textContent = String(state.dashboardStudents.length);
    el.statNormal.textContent = String(normal);
    el.statWarning.textContent = String(warning);
    el.statCritical.textContent = String(critical);
  }

  function applyDashboardFilters() {
    const query = el.dashSearch.value.trim().toLowerCase();
    const grade = el.dashGrade.value;
    const status = el.dashStatus.value;
    const onlyWithRecords = el.dashOnlyWithRecords.checked;

    let list = state.dashboardStudents.filter(function (s) {
      if (grade !== 'all' && s.grade !== grade) return false;
      if (status !== 'all' && getStatusMeta(s.netScore).key !== status) return false;
      if (onlyWithRecords && (!s.recordCount || s.recordCount <= 0)) return false;
      if (query) {
        const hay = (s.studentId + ' ' + s.fullName + ' ' + s.grade).toLowerCase();
        if (hay.indexOf(query) === -1) return false;
      }
      return true;
    });

    if (state.sortScoreDir === 'asc') {
      list = list.slice().sort(function (a, b) { return a.netScore - b.netScore; });
    } else if (state.sortScoreDir === 'desc') {
      list = list.slice().sort(function (a, b) { return b.netScore - a.netScore; });
    }

    state.filteredStudents = list;
    renderDashboardTable();
  }

  function toggleScoreSort() {
    if (state.sortScoreDir === 'none') state.sortScoreDir = 'asc';
    else if (state.sortScoreDir === 'asc') state.sortScoreDir = 'desc';
    else state.sortScoreDir = 'none';

    const ariaMap = { none: 'none', asc: 'ascending', desc: 'descending' };
    const iconMap = { none: '↕', asc: '↑', desc: '↓' };
    el.thSortScore.setAttribute('aria-sort', ariaMap[state.sortScoreDir]);
    el.sortIndicator.textContent = iconMap[state.sortScoreDir];
    applyDashboardFilters();
  }

  function renderDashboardTable() {
    const list = state.filteredStudents;
    el.dashResultCount.textContent = 'แสดง ' + list.length + ' จาก ' + state.dashboardStudents.length + ' คน';
    el.filteredCount.textContent = String(list.length);
    el.btnPrintFiltered.disabled = list.length === 0;
    updateSelectionSummary();

    if (!list.length) {
      el.dashStudentsTbody.innerHTML =
        '<tr><td colspan="9" class="empty-cell">ไม่พบรายชื่อนักเรียนที่ตรงกับเงื่อนไขการค้นหา</td></tr>';
      return;
    }

    el.dashStudentsTbody.innerHTML = list.map(function (s) {
      const st = getStatusMeta(s.netScore);
      const isChecked = state.selectedStudentIds.has(s.studentId);
      return (
        '<tr>' +
          '<td class="col-check">' +
            '<input type="checkbox" class="row-select-cb" data-student-id="' + escapeHtml(s.studentId) + '"' + (isChecked ? ' checked' : '') + ' aria-label="เลือก ' + escapeHtml(s.fullName) + '">' +
          '</td>' +
          '<td><strong>' + escapeHtml(s.studentId) + '</strong></td>' +
          '<td>' + escapeHtml(s.fullName) + '</td>' +
          '<td>' + escapeHtml(formatGradeRoom(s.grade, s.room)) + '</td>' +
          '<td class="col-num score-text-merit">' + escapeHtml(formatSignedPoints(s.meritPoints, true)) + '</td>' +
          '<td class="col-num score-text-demerit">' + escapeHtml(String(s.demeritPoints || 0)) + '</td>' +
          '<td class="col-num score-text-net">' + escapeHtml(String(s.netScore)) + '</td>' +
          '<td class="col-center"><span class="status-badge ' + st.className + '">' + escapeHtml(st.label) + '</span></td>' +
          '<td class="col-center">' +
            '<button type="button" class="btn btn-outline btn-sm btn-view-profile" data-student-id="' + escapeHtml(s.studentId) + '">' + (isAdminSession() ? 'ดูประวัติ / พิมพ์' : 'ดูประวัติ') + '</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('');

    el.dashStudentsTbody.querySelectorAll('.row-select-cb').forEach(function (cb) {
      cb.addEventListener('change', function () {
        const sid = cb.dataset.studentId;
        if (cb.checked) state.selectedStudentIds.add(sid);
        else state.selectedStudentIds.delete(sid);
        updateSelectionSummary();
      });
    });

    el.dashStudentsTbody.querySelectorAll('.btn-view-profile').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openStudentProfile(btn.dataset.studentId);
      });
    });
  }

  function updateSelectionSummary() {
    const selectedTotal = state.selectedStudentIds.size;
    el.selectedCount.textContent = String(selectedTotal);
    el.recordSelectedCount.textContent = String(selectedTotal);
    el.btnPrintSelected.disabled = selectedTotal === 0;
    el.btnRecordSelected.disabled = selectedTotal === 0;

    const visibleCount = state.filteredStudents.length;
    if (visibleCount === 0) {
      el.dashSelectAll.checked = false;
      el.dashSelectAll.indeterminate = false;
      return;
    }

    let visibleSelected = 0;
    state.filteredStudents.forEach(function (s) {
      if (state.selectedStudentIds.has(s.studentId)) visibleSelected++;
    });

    el.dashSelectAll.checked = visibleSelected === visibleCount;
    el.dashSelectAll.indeterminate = visibleSelected > 0 && visibleSelected < visibleCount;
  }

  // =========================================================================
  // Section 3: Teacher Student Profile
  // =========================================================================
  function openStudentProfile(studentId) {
    const student = state.dashboardStudents.find(function (s) {
      return s.studentId === studentId;
    });
    if (!student) return;

    state.activeProfileStudentId = studentId;
    state.profileFilterType = 'all';
    state.profileDateStart = '';
    state.profileDateEnd = '';

    el.profDateStart.value = '';
    el.profDateEnd.value = '';

    document.querySelectorAll('[data-prof-filter]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.profFilter === 'all');
    });

    renderProfileSummaryHeader(student);
    renderProfileHistoryTable();
    showView('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderProfileSummaryHeader(student) {
    const st = getStatusMeta(student.netScore);
    el.profStudentName.textContent = student.fullName;
    el.profStudentId.textContent = student.studentId;
    el.profStudentGrade.textContent = formatGradeRoom(student.grade, student.room);
    el.profStatusBadge.textContent = st.label;
    el.profStatusBadge.className = 'status-badge ' + st.className;

    el.profScoreBase.textContent = String(student.baseScore ?? CONFIG.BASE_SCORE);
    el.profScoreMerit.textContent = formatSignedPoints(student.meritPoints, true);
    el.profScoreDemerit.textContent = String(student.demeritPoints || 0);
    el.profScoreNet.textContent = String(student.netScore);
    el.profScoreNetCard.className = 'score-card score-card-net ' + st.className;
  }

  function getFilteredProfileRecords() {
    const all = state.dashboardRecordsByStudent.get(state.activeProfileStudentId) || [];
    return all.filter(function (rec) {
      if (state.profileFilterType !== 'all' && rec.type !== state.profileFilterType) return false;
      if (state.profileDateStart && (!rec.isoDate || rec.isoDate < state.profileDateStart)) return false;
      if (state.profileDateEnd && (!rec.isoDate || rec.isoDate > state.profileDateEnd)) return false;
      return true;
    });
  }

  function renderProfileHistoryTable() {
    const all = state.dashboardRecordsByStudent.get(state.activeProfileStudentId) || [];
    const filtered = getFilteredProfileRecords();
    const student = state.dashboardStudents.find(function (s) {
      return s.studentId === state.activeProfileStudentId;
    });

    el.profRecordCount.textContent = 'แสดง ' + filtered.length + ' รายการ (จากทั้งหมด ' + all.length + ' รายการ)';

    if (!filtered.length) {
      el.profHistoryTbody.innerHTML =
        '<tr><td colspan="6" class="empty-cell">ไม่พบประวัติพฤติกรรมในช่วงวันที่หรือเงื่อนไขที่เลือก</td></tr>';
      return;
    }

    el.profHistoryTbody.innerHTML = filtered.map(function (rec) {
      return renderHistoryRowHtml(rec, student ? student.fullName : '', true, true);
    }).join('');
  }

  function renderHistoryRowHtml(rec, studentName, showTeacher, showPhotos) {
    const pointsClass = rec.points > 0 ? 'points-merit' : (rec.points < 0 ? 'points-demerit' : 'points-neutral');
    const pointsText = rec.points > 0 ? '+' + rec.points : String(rec.points);
    const detailDisplay = rec.detail && rec.detail !== rec.title ? rec.detail : '-';

    let html =
      '<tr>' +
        '<td>' + escapeHtml(rec.displayDate || '-') + '</td>' +
        '<td><strong>' + escapeHtml(rec.title || '-') + '</strong></td>' +
        '<td>' + escapeHtml(detailDisplay) + '</td>' +
        '<td class="col-num"><span class="points-pill ' + pointsClass + '">' + escapeHtml(pointsText) + '</span></td>';

    if (showTeacher) {
      html += '<td>' + escapeHtml(rec.teacher || '-') + '</td>';
    }

    if (showPhotos) {
      if (isSafeUrl(rec.imageUrl)) {
        const caption = (studentName ? studentName + ' — ' : '') + (rec.title || '') + ' (' + (rec.displayDate || '') + ')';
        html +=
          '<td class="col-center">' +
            '<button type="button" class="btn btn-photo" ' +
              'data-photo-url="' + escapeHtml(rec.imageUrl) + '" ' +
              'data-photo-title="รูปภาพหลักฐานพฤติกรรม" ' +
              'data-photo-caption="' + escapeHtml(caption) + '">' +
              '🖼️ ดูรูปภาพ' +
            '</button>' +
          '</td>';
      } else {
        html += '<td class="col-center">-</td>';
      }
    }

    html += '</tr>';
    return html;
  }

  // =========================================================================
  // Section 4: Record Behavior Modal (Single & Batch, Phayao 2 Care Append-Only)
  // =========================================================================
  function openRecordModal(preselectedIds) {
    state.recSelectedIds = new Set(Array.isArray(preselectedIds) ? preselectedIds : []);
    el.recTeacherName.textContent = (state.session && state.session.displayName) || 'ครูผู้บันทึก';
    el.recStudentSearch.value = '';
    el.recDetail.value = '';
    el.recCustomTitle.value = '';
    el.recFormError.hidden = true;
    el.recDatetime.value = getLocalDateTimeInputValue(new Date());
    clearRecordPhoto();

    const dashGrade = el.dashGrade.value || 'all';
    let initialFilter = dashGrade;
    if (state.recSelectedIds.size > 0) {
      const selectedGrades = new Set();
      state.recSelectedIds.forEach(function (sid) {
        const st = state.dashboardStudents.find(function (s) { return s.studentId === sid; });
        if (st && st.grade) selectedGrades.add(st.grade);
      });
      const isMixedGrades = selectedGrades.size > 1;
      const hasOutsideDashGrade = dashGrade !== 'all' && Array.from(selectedGrades).some(function (g) { return g !== dashGrade; });
      if (isMixedGrades || hasOutsideDashGrade || dashGrade === 'all') {
        initialFilter = '__selected__';
      }
    }
    syncRecordGradeFilterOptions(initialFilter);

    setRecordType('demerit');
    renderRecordSelectedChips();
    renderRecordStudentPicker();

    if (typeof el.recordModal.showModal === 'function') {
      el.recordModal.showModal();
    }
  }

  function setRecordType(type) {
    state.recType = type === 'merit' ? 'merit' : 'demerit';
    document.querySelectorAll('[data-rec-type]').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.recType === state.recType);
    });
    el.recPointsSignLabel.textContent = state.recType === 'merit' ? 'เพิ่ม +' : 'หัก -';
    populateBehaviorDropdown();
    updateRecordPointsPreview();
  }

  function populateBehaviorDropdown() {
    const list = state.recType === 'merit'
      ? (state.dropdowns.merit || [])
      : (state.dropdowns.demerit || []);

    let html = '<option value="">-- เลือกรายการพฤติกรรม --</option>';
    list.forEach(function (item, idx) {
      html += '<option value="' + idx + '">' + escapeHtml(item.label) + '</option>';
    });
    html += '<option value="__custom__">✏️ อื่นๆ (ระบุหัวข้อพฤติกรรมเอง)</option>';

    el.recBehaviorSelect.innerHTML = html;
    el.recCustomTitleWrap.hidden = true;
    el.recPoints.value = '5';
    updateRecordPointsPreview();
  }

  function handleBehaviorDropdownChange() {
    const val = el.recBehaviorSelect.value;
    if (val === '__custom__') {
      el.recCustomTitleWrap.hidden = false;
      el.recCustomTitle.focus();
      updateRecordPointsPreview();
      return;
    }
    el.recCustomTitleWrap.hidden = true;
    const list = state.recType === 'merit' ? state.dropdowns.merit : state.dropdowns.demerit;
    const item = list[parseInt(val, 10)];
    if (item && item.points) {
      el.recPoints.value = String(item.points);
    }
    updateRecordPointsPreview();
  }

  function updateRecordPointsPreview() {
    if (!el.recPointsPreview) return;
    const absVal = Math.max(0, Math.abs(Number(el.recPoints.value) || 0));
    const isMerit = state.recType === 'merit';
    el.recPointsPreview.textContent = (isMerit ? '+' : '-') + absVal;
    el.recPointsPreview.className = 'points-preview-pill ' + (isMerit ? 'points-merit' : 'points-demerit');
  }

  function getVisiblePickerStudents() {
    const grade = el.recGradeFilter.value;
    const q = el.recStudentSearch.value.trim().toLowerCase();
    return state.dashboardStudents.filter(function (s) {
      if (grade === '__selected__') {
        if (!state.recSelectedIds.has(s.studentId)) return false;
      } else if (grade !== 'all' && s.grade !== grade) {
        return false;
      }
      if (q) {
        const hay = (s.studentId + ' ' + s.fullName + ' ' + s.grade).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderRecordStudentPicker() {
    const visible = getVisiblePickerStudents();
    if (!visible.length) {
      el.recStudentList.innerHTML = '<div class="empty-cell" style="padding:14px;">ไม่พบรายชื่อนักเรียน</div>';
      return;
    }

    el.recStudentList.innerHTML = visible.map(function (s) {
      const checked = state.recSelectedIds.has(s.studentId);
      return (
        '<label class="picker-item' + (checked ? ' is-selected' : '') + '">' +
          '<input type="checkbox" class="rec-student-cb" value="' + escapeHtml(s.studentId) + '"' + (checked ? ' checked' : '') + '>' +
          '<span><strong>' + escapeHtml(s.studentId) + '</strong> ' + escapeHtml(s.fullName) + '</span>' +
          '<span class="picker-item-meta">' + escapeHtml(formatGradeRoom(s.grade, s.room)) + ' • ' + escapeHtml(String(s.netScore)) + ' คะแนน</span>' +
        '</label>'
      );
    }).join('');

    el.recStudentList.querySelectorAll('.rec-student-cb').forEach(function (cb) {
      cb.addEventListener('change', function () {
        if (cb.checked) state.recSelectedIds.add(cb.value);
        else state.recSelectedIds.delete(cb.value);
        cb.closest('.picker-item').classList.toggle('is-selected', cb.checked);
        const filterChanged = renderRecordSelectedChips();
        if (filterChanged || el.recGradeFilter.value === '__selected__') {
          renderRecordStudentPicker();
        }
      });
    });
  }

  function selectVisibleStudentsInPicker() {
    getVisiblePickerStudents().forEach(function (s) {
      state.recSelectedIds.add(s.studentId);
    });
    renderRecordSelectedChips();
    renderRecordStudentPicker();
  }

  function renderRecordSelectedChips() {
    const ids = Array.from(state.recSelectedIds);
    el.recSelectedCount.textContent = String(ids.length);
    const filterChanged = syncRecordGradeFilterOptions();

    if (!ids.length) {
      el.recSelectedChips.innerHTML = '';
      return filterChanged;
    }

    el.recSelectedChips.innerHTML = ids.map(function (sid) {
      const s = state.dashboardStudents.find(function (st) { return st.studentId === sid; });
      const gradeText = s ? formatGradeRoom(s.grade, s.room) : '';
      const label = s ? s.studentId + ' ' + s.fullName + (gradeText ? ' (' + gradeText + ')' : '') : sid;
      return (
        '<span class="selected-student-chip">' +
          escapeHtml(label) +
          '<button type="button" data-remove-rec-sid="' + escapeHtml(sid) + '" aria-label="ลบ ' + escapeHtml(label) + '">×</button>' +
        '</span>'
      );
    }).join('');

    el.recSelectedChips.querySelectorAll('[data-remove-rec-sid]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.recSelectedIds.delete(btn.dataset.removeRecSid);
        renderRecordSelectedChips();
        renderRecordStudentPicker();
      });
    });
    return filterChanged;
  }

  async function handlePhotoFileSelect() {
    const file = el.recPhotoInput.files && el.recPhotoInput.files[0];
    if (!file) {
      clearRecordPhoto();
      return;
    }
    try {
      const compressed = await compressImageFile(file, 1280, 0.78);
      state.recPhotoBase64 = compressed.dataUrl;
      state.recPhotoName = file.name;
      el.recPhotoPreview.src = compressed.dataUrl;
      el.recPhotoMeta.textContent = file.name + ' (ย่อแล้ว ' + Math.round(compressed.byteSize / 1024) + ' KB)';
      el.recPhotoPreviewWrap.hidden = false;
      el.btnRecClearPhoto.hidden = false;
    } catch (err) {
      showError(el.recFormError, 'ไม่สามารถอ่านไฟล์รูปภาพได้: ' + err.message);
      clearRecordPhoto();
    }
  }

  function clearRecordPhoto() {
    state.recPhotoBase64 = '';
    state.recPhotoName = '';
    el.recPhotoInput.value = '';
    el.recPhotoPreview.src = '';
    el.recPhotoPreviewWrap.hidden = true;
    el.btnRecClearPhoto.hidden = true;
  }

  function compressImageFile(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('อ่านไฟล์ไม่สำเร็จ')); };
      reader.onload = function () {
        const img = new Image();
        img.onerror = function () { reject(new Error('ไฟล์ไม่ใช่รูปภาพที่รองรับ')); };
        img.onload = function () {
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round(h * (maxDim / w));
              w = maxDim;
            } else {
              w = Math.round(w * (maxDim / h));
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const byteSize = Math.round((dataUrl.length * 3) / 4);
          resolve({ dataUrl: dataUrl, byteSize: byteSize });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleSubmitBehaviorRecord() {
    el.recFormError.hidden = true;

    const studentIds = Array.from(state.recSelectedIds);
    if (!studentIds.length) {
      showError(el.recFormError, 'กรุณาเลือกนักเรียนอย่างน้อย 1 คน');
      return;
    }

    const selectVal = el.recBehaviorSelect.value;
    let title = '';
    if (selectVal === '__custom__') {
      title = el.recCustomTitle.value.trim();
    } else if (selectVal !== '') {
      const list = state.recType === 'merit' ? state.dropdowns.merit : state.dropdowns.demerit;
      const item = list[parseInt(selectVal, 10)];
      title = item ? item.cleanTitle : '';
    }

    if (!title) {
      showError(el.recFormError, 'กรุณาเลือกหรือพิมพ์รายการพฤติกรรม');
      return;
    }

    const points = Math.abs(Number(el.recPoints.value) || 0);
    if (points <= 0) {
      showError(el.recFormError, 'กรุณาระบุคะแนนที่มากกว่า 0');
      return;
    }

    const detail = el.recDetail.value.trim();
    const actionDate = el.recDatetime.value || getLocalDateTimeInputValue(new Date());

    setLoading(true, 'กำลังบันทึกพฤติกรรมลงฐานข้อมูลพะเยาทูแคร์ (' + studentIds.length + ' คน)...');
    el.btnRecSubmit.disabled = true;

    try {
      const res = await apiRequest('addBehaviorRecords', {
        token: state.session && state.session.token,
        studentIds: studentIds,
        type: state.recType,
        title: title,
        detail: detail,
        points: points,
        actionDate: actionDate,
        photoBase64: state.recPhotoBase64 || '',
        photoName: state.recPhotoName || ''
      });

      if (!res || !res.ok) {
        if (res && res.code === 'UNAUTHORIZED') {
          el.recordModal.close();
          showToast(res.message || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่', 'error');
          handleLogout();
          selectTab('teacher');
          return;
        }
        showError(el.recFormError, (res && res.message) || 'บันทึกไม่สำเร็จ กรุณาลองใหม่');
        return;
      }

      const created = Array.isArray(res.records) ? res.records : [];
      created.forEach(function (rec) {
        state.allRecords.unshift(rec);
      });
      rebuildRecordsMap();
      studentIds.forEach(recalculateStudentSummaryInPlace);

      renderOverviewStats();
      applyDashboardFilters();

      if (state.activeProfileStudentId) {
        const activeStudent = state.dashboardStudents.find(function (s) {
          return s.studentId === state.activeProfileStudentId;
        });
        if (activeStudent) {
          renderProfileSummaryHeader(activeStudent);
          renderProfileHistoryTable();
        }
      }

      el.recordModal.close();
      showToast('บันทึกพฤติกรรมเรียบร้อยแล้ว (' + created.length + ' รายการ)', 'success');
    } catch (err) {
      showError(el.recFormError, 'เกิดข้อผิดพลาดในการบันทึก: ' + err.message);
    } finally {
      el.btnRecSubmit.disabled = false;
      setLoading(false);
    }
  }

  // =========================================================================
  // Section 5: Daily Evening Report Modal (Copy for LINE + Download PNG Card)
  // =========================================================================
  function openDailyReportModal() {
    el.reportDate.value = getTodayIso();
    state.reportGrade = 'all';
    generateDailyReportContent();
    if (typeof el.dailyReportModal.showModal === 'function') {
      el.dailyReportModal.showModal();
    }
  }

  function applyQuickReportDate(mode) {
    if (mode === 'today') {
      el.reportDate.value = getTodayIso();
    } else if (mode === 'yesterday') {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      el.reportDate.value = toIsoDate(d);
    } else if (mode === 'latest') {
      const gradeFilter = state.reportGrade && state.reportGrade !== 'all' ? state.reportGrade : '';
      const stuGradeMap = new Map();
      if (gradeFilter) {
        state.dashboardStudents.forEach(function (s) { stuGradeMap.set(s.studentId, s.grade || ''); });
      }
      let latestGradeIso = '';
      let latestAllIso = '';
      state.allRecords.forEach(function (r) {
        if (!r.isoDate) return;
        if (r.isoDate > latestAllIso) latestAllIso = r.isoDate;
        if (gradeFilter && stuGradeMap.get(r.studentId) === gradeFilter && r.isoDate > latestGradeIso) {
          latestGradeIso = r.isoDate;
        }
      });
      el.reportDate.value = latestGradeIso || latestAllIso || getTodayIso();
    }
    generateDailyReportContent();
  }

  function renderDailyReportGradeButtons(isoDate) { 
    if (!el.reportGradeBtns) return;
    const grades = getSortedGrades();
    if (state.reportGrade !== 'all' && grades.indexOf(state.reportGrade) === -1) {
      state.reportGrade = 'all';
    }

    const studentGradeMap = new Map();
    state.dashboardStudents.forEach(function (s) {
      studentGradeMap.set(s.studentId, s.grade || '');
    });

    const countByGrade = new Map();
    let totalCount = 0;
    state.allRecords.forEach(function (r) {
      if (r.isoDate !== isoDate) return;
      totalCount++;
      const g = studentGradeMap.get(r.studentId) || '';
      if (g) countByGrade.set(g, (countByGrade.get(g) || 0) + 1);
    });

    const items = [{ value: 'all', label: 'ทุกระดับชั้น', count: totalCount }].concat(
      grades.map(function (g) {
        return { value: g, label: g, count: countByGrade.get(g) || 0 };
      })
    );

    el.reportGradeBtns.innerHTML = items.map(function (item) {
      const isActive = state.reportGrade === item.value;
      const hasRec = item.count > 0;
      const classes = 'report-grade-btn' + (isActive ? ' active' : '') + (hasRec ? ' has-records' : '');
      const badge = hasRec ? '<span class="report-grade-badge">' + item.count + '</span>' : '';
      return (
        '<button type="button" class="' + classes + '" data-report-grade="' + escapeHtml(item.value) + '" aria-pressed="' + (isActive ? 'true' : 'false') + '">' +
          escapeHtml(item.label) + badge +
        '</button>'
      );
    }).join('');

    el.reportGradeBtns.querySelectorAll('[data-report-grade]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.reportGrade = btn.dataset.reportGrade || 'all';
        generateDailyReportContent();
      });
    });
  }

  function getDailyReportDataset(isoDate, gradeFilter) {
    const selectedGrade = gradeFilter || 'all';
    const studentMap = new Map();
    state.dashboardStudents.forEach(function (s) {
      studentMap.set(s.studentId, s);
    });

    const dayRecords = state.allRecords.filter(function (r) {
      if (r.isoDate !== isoDate) return false;
      if (selectedGrade !== 'all') {
        const st = studentMap.get(r.studentId);
        if (!st || st.grade !== selectedGrade) return false;
      }
      return true;
    });
    const meritRecords = dayRecords.filter(function (r) { return r.points > 0; });
    const demeritRecords = dayRecords.filter(function (r) { return r.points < 0; });

    const watchlistStudents = state.dashboardStudents
      .filter(function (s) {
        if (selectedGrade !== 'all' && s.grade !== selectedGrade) return false;
        return s.netScore < CONFIG.SCORE_THRESHOLDS.NORMAL;
      })
      .sort(function (a, b) { return a.netScore - b.netScore; });

    return {
      isoDate: isoDate,
      gradeFilter: selectedGrade,
      gradeLabel: selectedGrade === 'all' ? 'ทุกระดับชั้น' : 'ระดับชั้น ' + selectedGrade,
      thaiDate: formatIsoToThaiFull(isoDate),
      dayRecords: dayRecords,
      meritRecords: meritRecords,
      demeritRecords: demeritRecords,
      watchlistStudents: watchlistStudents,
      studentMap: studentMap
    };
  }

  function generateDailyReportContent() {
    const isoDate = el.reportDate.value || getTodayIso();
    const showNames = el.reportOptNames.checked;
    const showWatchlist = el.reportOptWatchlist.checked;
    const showLink = el.reportOptLink.checked;

    renderDailyReportGradeButtons(isoDate);

    const data = getDailyReportDataset(isoDate, state.reportGrade);
    el.repStatTotal.textContent = String(data.dayRecords.length);
    el.repStatMerit.textContent = String(data.meritRecords.length);
    el.repStatDemerit.textContent = String(data.demeritRecords.length);

    const isSingleGrade = data.gradeFilter !== 'all';
    const lines = [];
    lines.push('📋 รายงานพฤติกรรมนักเรียนประจำวัน' + (isSingleGrade ? ' (' + data.gradeLabel + ')' : ''));
    lines.push('🏫 ' + CONFIG.SCHOOL_NAME);
    lines.push('📅 วัน' + data.thaiDate);
    lines.push('');

    if (!data.dayRecords.length) {
      lines.push(isSingleGrade
        ? '✅ วันนี้ไม่มีรายการตัดคะแนนพฤติกรรม (' + data.gradeLabel + ' ปกติ)'
        : '✅ วันนี้ไม่มีรายการตัดคะแนนพฤติกรรม (ปกติทุกชั้นเรียน)');
    } else {
      lines.push('📊 สรุปการบันทึกพฤติกรรมวันนี้ (' + data.dayRecords.length + ' รายการ)');
      lines.push('• 🌟 ความดี (+): ' + data.meritRecords.length + ' รายการ');
      lines.push('• ⚠️ ความผิด (-): ' + data.demeritRecords.length + ' รายการ');

      if (data.meritRecords.length) {
        lines.push('');
        lines.push('🌟 บันทึกความดีวันนี้:');
        appendGroupedReportLines(lines, data.meritRecords, data.studentMap, showNames, '+');
      }

      if (data.demeritRecords.length) {
        lines.push('');
        lines.push('⚠️ บันทึกความผิดวันนี้:');
        appendGroupedReportLines(lines, data.demeritRecords, data.studentMap, showNames, '');
      }
    }

    if (showWatchlist && data.watchlistStudents.length) {
      const criticalCount = data.watchlistStudents.filter(function (s) {
        return s.netScore < CONFIG.SCORE_THRESHOLDS.WARNING;
      }).length;
      const warningCount = data.watchlistStudents.length - criticalCount;

      lines.push('');
      lines.push(isSingleGrade
        ? '🔔 สรุปกลุ่มเฝ้าระวังสะสม' + data.gradeLabel + ':'
        : '🔔 สรุปกลุ่มเฝ้าระวังสะสมทั้งโรงเรียน:');
      lines.push('• ต้องดูแลพิเศษ (<' + CONFIG.SCORE_THRESHOLDS.WARNING + '): ' + criticalCount + ' คน | เฝ้าระวัง (<' + CONFIG.SCORE_THRESHOLDS.NORMAL + '): ' + warningCount + ' คน');

      if (showNames) {
        const topList = data.watchlistStudents.slice(0, 8);
        topList.forEach(function (s) {
          const icon = s.netScore < CONFIG.SCORE_THRESHOLDS.WARNING ? '🔴' : '🟡';
          lines.push('  ' + icon + ' ' + s.fullName + ' (' + formatGradeRoom(s.grade, s.room) + ') คงเหลือ ' + s.netScore + ' คะแนน');
        });
        if (data.watchlistStudents.length > topList.length) {
          lines.push('  ...และอีก ' + (data.watchlistStudents.length - topList.length) + ' คน');
        }
      }
    }

    const teacherName = (state.session && state.session.displayName) || 'ฝ่ายปกครอง';
    const nowTime = pad2(new Date().getHours()) + ':' + pad2(new Date().getMinutes()) + ' น.';
    lines.push('');
    lines.push('👤 ผู้รายงาน: ' + teacherName + ' (เวลา ' + nowTime + ')');

    if (showLink) {
      const link = String(CONFIG.PUBLIC_APP_URL || '').trim() || window.location.href.split('#')[0];
      if (/^https?:\/\//i.test(link)) {
        lines.push('🔗 ตรวจสอบคะแนน/พิมพ์รายงาน: ' + link);
      }
    }

    el.dailyReportTextarea.value = lines.join('\n');
  }

  function summarizeRecordsByTitle(records, studentMap) {
    const map = new Map();
    records.forEach(function (rec) {
      const key = truncateText(rec.title || '-', 56);
      if (!map.has(key)) { map.set(key, { title: key, count: 0, grades: new Set() }); }
      const entry = map.get(key);
      entry.count++;
      const s = studentMap.get(rec.studentId);
      if (s && s.grade) entry.grades.add(formatGradeRoom(s.grade, s.room));
    });
    return Array.from(map.values()).map(function (entry) {
      return {
        title: entry.title,
        count: entry.count,
        gradesText: entry.grades.size ? Array.from(entry.grades).join(', ') : 'ทุกชั้น'
      };
    });
  }

  function appendGroupedReportLines(lines, records, studentMap, showNames, plusPrefix) {
    if (showNames) {
      records.forEach(function (rec, idx) {
        const s = studentMap.get(rec.studentId);
        const namePart = s ? s.fullName + ' (' + formatGradeRoom(s.grade, s.room) + ')' : 'รหัส ' + rec.studentId;
        const pts = rec.points > 0 ? plusPrefix + rec.points : String(rec.points);
        const shortTitle = truncateText(rec.title, 48);
        lines.push((idx + 1) + '. ' + namePart + ' — ' + shortTitle + ' (' + pts + ')');
      });
    } else {
      summarizeRecordsByTitle(records, studentMap).forEach(function (g, idx) {
        lines.push((idx + 1) + '. ' + g.title + ' — จำนวน ' + g.count + ' คน (' + g.gradesText + ')');
      });
    }
  }

  async function copyDailyReportText() {
    const text = el.dailyReportTextarea.value;
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        el.dailyReportTextarea.select();
        document.execCommand('copy');
      }
      showToast('คัดลอกข้อความรายงานแล้ว พร้อมวางส่ง LINE ได้เลย!', 'success');
    } catch (err) {
      el.dailyReportTextarea.select();
      document.execCommand('copy');
      showToast('คัดลอกข้อความเรียบร้อยแล้ว', 'success');
    }
  }

  function tryLoadLogoForCanvas() {
    return new Promise(function (resolve) {
      const logoUrl = String(CONFIG.SCHOOL_LOGO_URL || '').trim();
      if (!logoUrl || window.location.protocol === 'file:') {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = logoUrl;
    });
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const str = String(text || '');
    if (ctx.measureText(str).width <= maxWidth) return [str];
    const lines = [];
    let current = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = ch;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function renderDailySummaryCanvas(data, opts, logoImg) {
    const W = 1080;
    const PAD = 56;
    const CONTENT_W = W - PAD * 2;
    const fontFamily = '"Noto Sans Thai", "Sarabun", system-ui, sans-serif';
    const isSingleGrade = data.gradeFilter !== 'all';
    const normalText = isSingleGrade
      ? 'วันนี้ไม่มีรายการตัดคะแนนพฤติกรรม (' + data.gradeLabel + ' ปกติ)'
      : 'วันนี้ไม่มีรายการตัดคะแนนพฤติกรรม (ปกติทุกชั้นเรียน)';

    const sections = [];
    if (!data.dayRecords.length) {
      sections.push({ type: 'banner-ok', text: normalText });
    } else {
      if (data.meritRecords.length) {
        const meritLines = opts.showNames
          ? data.meritRecords.slice(0, 12).map(function (r, i) {
              const s = data.studentMap.get(r.studentId);
              const who = s ? s.fullName + ' (' + formatGradeRoom(s.grade, s.room) + ')' : 'รหัส ' + r.studentId;
              return (i + 1) + '. ' + who + ' — ' + r.title + ' (+' + r.points + ')';
            })
          : summarizeRecordsByTitle(data.meritRecords, data.studentMap).slice(0, 10).map(function (g, i) {
              return (i + 1) + '. ' + g.title + ' — จำนวน ' + g.count + ' คน (' + g.gradesText + ')';
            });
        if (opts.showNames && data.meritRecords.length > 12) {
          meritLines.push('... และอีก ' + (data.meritRecords.length - 12) + ' รายการ');
        }
        sections.push({
          type: 'list',
          heading: 'สรุปการบันทึกพฤติกรรมวันนี้: ความดี (' + data.meritRecords.length + ' รายการ)',
          accent: '#15803d', bg: '#f0fdf4', border: '#86efac', lines: meritLines
        });
      }
      if (!data.demeritRecords.length) {
        sections.push({ type: 'banner-ok', text: normalText });
      } else {
        const demeritLines = opts.showNames
          ? data.demeritRecords.slice(0, 12).map(function (r, i) {
              const s = data.studentMap.get(r.studentId);
              const who = s ? s.fullName + ' (' + formatGradeRoom(s.grade, s.room) + ')' : 'รหัส ' + r.studentId;
              return (i + 1) + '. ' + who + ' — ' + r.title + ' (' + r.points + ')';
            })
          : summarizeRecordsByTitle(data.demeritRecords, data.studentMap).slice(0, 10).map(function (g, i) {
              return (i + 1) + '. ' + g.title + ' — จำนวน ' + g.count + ' คน (' + g.gradesText + ')';
            });
        if (opts.showNames && data.demeritRecords.length > 12) {
          demeritLines.push('... และอีก ' + (data.demeritRecords.length - 12) + ' รายการ');
        }
        sections.push({
          type: 'list',
          heading: 'สรุปการบันทึกพฤติกรรมวันนี้: ความผิด (' + data.demeritRecords.length + ' รายการ)',
          accent: '#b91c1c', bg: '#fef2f2', border: '#fca5a5', lines: demeritLines
        });
      }
    }

    if (opts.showWatchlist && data.watchlistStudents.length) {
      const watchLines = [];
      if (opts.showNames) {
        data.watchlistStudents.slice(0, 10).forEach(function (s, i) {
          const tag = s.netScore < CONFIG.SCORE_THRESHOLDS.WARNING ? '[ต้องดูแลพิเศษ]' : '[เฝ้าระวัง]';
          watchLines.push((i + 1) + '. ' + s.fullName + ' (' + formatGradeRoom(s.grade, s.room) + ') คงเหลือ ' + s.netScore + ' คะแนน ' + tag);
        });
        if (data.watchlistStudents.length > 10) {
          watchLines.push('... และอีก ' + (data.watchlistStudents.length - 10) + ' คน');
        }
      } else {
        const critCount = data.watchlistStudents.filter(function (s) { return s.netScore < CONFIG.SCORE_THRESHOLDS.WARNING; }).length;
        const warnCount = data.watchlistStudents.length - critCount;
        watchLines.push('ต้องดูแลพิเศษ (<' + CONFIG.SCORE_THRESHOLDS.WARNING + '): ' + critCount + ' คน  |  เฝ้าระวัง (<' + CONFIG.SCORE_THRESHOLDS.NORMAL + '): ' + warnCount + ' คน');
      }
      sections.push({
        type: 'list',
        heading: (isSingleGrade ? 'กลุ่มเฝ้าระวังสะสม' + data.gradeLabel : 'กลุ่มเฝ้าระวังสะสมทั้งโรงเรียน') + ' (<' + CONFIG.SCORE_THRESHOLDS.NORMAL + ' คะแนน) — ' + data.watchlistStudents.length + ' คน',
        accent: '#b45309', bg: '#fffbeb', border: '#fcd34d', lines: watchLines
      });
    }

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    mCtx.font = '500 25px ' + fontFamily;

    let bodyHeight = 0;
    sections.forEach(function (sec) {
      if (sec.type === 'banner-ok') {
        sec.boxHeight = 96;
      } else {
        const wrapped = [];
        sec.lines.forEach(function (line) {
          wrapCanvasText(mCtx, line, CONTENT_W - 56).forEach(function (wLine) { wrapped.push(wLine); });
        });
        sec.wrappedLines = wrapped;
        sec.boxHeight = 76 + wrapped.length * 38 + 24;
      }
      bodyHeight += sec.boxHeight + 24;
    });

    const HEADER_H = 220;
    const KPI_H = 148;
    const FOOTER_H = 92;
    const TOTAL_H = HEADER_H + 34 + KPI_H + 30 + bodyHeight + FOOTER_H;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = TOTAL_H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, W, TOTAL_H);

    const grad = ctx.createLinearGradient(0, 0, W, HEADER_H);
    grad.addColorStop(0, '#1e3a8a');
    grad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, HEADER_H);

    let textStartX = PAD;
    if (logoImg) {
      ctx.drawImage(logoImg, PAD, 54, 112, 112);
      textStartX = PAD + 138;
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 38px ' + fontFamily;
    ctx.fillText('รายงานพฤติกรรมนักเรียนประจำวัน' + (isSingleGrade ? ' (' + data.gradeLabel + ')' : ''), textStartX, 98);

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 27px ' + fontFamily;
    ctx.fillText(CONFIG.SCHOOL_NAME, textStartX, 142);

    ctx.fillStyle = '#fde047';
    ctx.font = '600 24px ' + fontFamily;
    ctx.fillText('วัน' + data.thaiDate, textStartX, 182);

    let y = HEADER_H + 34;
    const kpiGap = 20;
    const kpiW = (CONTENT_W - kpiGap * 2) / 3;
    const cards = [
      { label: 'รายการวันนี้ทั้งหมด', value: String(data.dayRecords.length), bg: '#ffffff', color: '#0f172a', border: '#cbd5e1' },
      { label: 'ความดี (+)', value: String(data.meritRecords.length), bg: '#f0fdf4', color: '#15803d', border: '#86efac' },
      { label: 'ความผิด (-)', value: String(data.demeritRecords.length), bg: '#fef2f2', color: '#b91c1c', border: '#fca5a5' }
    ];
    cards.forEach(function (c, i) {
      const x = PAD + i * (kpiW + kpiGap);
      roundRect(ctx, x, y, kpiW, KPI_H, 16, c.bg, c.border);
      ctx.fillStyle = '#475569';
      ctx.font = '600 24px ' + fontFamily;
      ctx.textAlign = 'center';
      ctx.fillText(c.label, x + kpiW / 2, y + 48);
      ctx.fillStyle = c.color;
      ctx.font = '700 58px ' + fontFamily;
      ctx.fillText(c.value, x + kpiW / 2, y + 118);
    });
    ctx.textAlign = 'left';

    y += KPI_H + 30;
    sections.forEach(function (sec) {
      if (sec.type === 'banner-ok') {
        roundRect(ctx, PAD, y, CONTENT_W, sec.boxHeight, 16, '#dcfce7', '#86efac');
        ctx.fillStyle = '#15803d';
        ctx.font = '700 28px ' + fontFamily;
        ctx.textAlign = 'center';
        ctx.fillText('✓  ' + sec.text, W / 2, y + 58);
        ctx.textAlign = 'left';
      } else {
        roundRect(ctx, PAD, y, CONTENT_W, sec.boxHeight, 16, sec.bg, sec.border);
        ctx.fillStyle = sec.accent;
        ctx.font = '700 27px ' + fontFamily;
        ctx.fillText(sec.heading, PAD + 28, y + 48);
        ctx.fillStyle = '#1e293b';
        ctx.font = '500 25px ' + fontFamily;
        let ly = y + 92;
        sec.wrappedLines.forEach(function (wLine) {
          ctx.fillText(wLine, PAD + 28, ly);
          ly += 38;
        });
      }
      y += sec.boxHeight + 24;
    });

    const teacherName = (state.session && state.session.displayName) || 'ฝ่ายปกครอง';
    ctx.fillStyle = '#475569';
    ctx.font = '500 22px ' + fontFamily;
    ctx.textAlign = 'center';
    ctx.fillText('ผู้รายงาน: ' + teacherName + '   •   กลุ่มเฝ้าระวังสะสม (<' + CONFIG.SCORE_THRESHOLDS.NORMAL + '): ' + data.watchlistStudents.length + ' คน', W / 2, TOTAL_H - 36);
    ctx.textAlign = 'left';
    return canvas;
  }

  async function downloadDailyReportPng() {
    const isoDate = el.reportDate.value || getTodayIso();
    const data = getDailyReportDataset(isoDate, state.reportGrade);
    const isSingleGrade = data.gradeFilter !== 'all';
    const opts = {
      showNames: el.reportOptNames.checked,
      showWatchlist: el.reportOptWatchlist.checked
    };

    const logoImg = await tryLoadLogoForCanvas();
    let dataUrl = '';
    try {
      dataUrl = renderDailySummaryCanvas(data, opts, logoImg).toDataURL('image/png');
    } catch (taintErr) {
      dataUrl = renderDailySummaryCanvas(data, opts, null).toDataURL('image/png');
    }

    const a = document.createElement('a');
    a.download = 'รายงานพฤติกรรมประจำวัน' + (isSingleGrade ? '_' + data.gradeFilter : '') + '_' + isoDate + '.png';
    a.href = dataUrl;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('บันทึกภาพสรุปรายงาน (PNG) เรียบร้อยแล้ว', 'success');
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }

  // =========================================================================
  // Section 6: Official A4 Report Printing (Single & Batch)
  // =========================================================================
  function printTeacherBatch(students) {
    if (!students.length) return;
    if (students.length > 50) {
      const ok = confirm('คุณกำลังสั่งพิมพ์รายงานจำนวน ' + students.length + ' คน ต้องการดำเนินการต่อหรือไม่?');
      if (!ok) return;
    }

    const items = students.map(function (student) {
      return {
        student: student,
        records: state.dashboardRecordsByStudent.get(student.studentId) || [],
        dateRangeLabel: 'ทั้งหมด'
      };
    });

    printReports(items, { showTeacherName: true });
  }

  function printReports(reportItems, options) {
    const showTeacherName = Boolean(options && options.showTeacherName);
    const printedAt = formatThaiFullDate(new Date());

    const sheetsHtml = reportItems.map(function (item) {
      return buildSinglePrintSheetHtml(item.student, item.records, item.dateRangeLabel, printedAt, {
        showTeacherName: showTeacherName
      });
    }).join('');

    el.printArea.innerHTML = sheetsHtml;
    el.printArea.setAttribute('aria-hidden', 'false');

    const imgs = Array.from(el.printArea.querySelectorAll('img'));
    if (!imgs.length) {
      window.print();
      return;
    }

    Promise.race([
      Promise.all(imgs.map(function (img) {
        if (img.complete) return Promise.resolve();
        return new Promise(function (resolve) {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      })),
      delay(3500)
    ]).then(function () {
      window.print();
    });
  }

  function buildSinglePrintSheetHtml(student, records, dateRangeLabel, printedAt, opts) {
    const st = getStatusMeta(student.netScore);
    const baseScore = student.baseScore ?? CONFIG.BASE_SCORE;
    const merit = student.meritPoints || 0;
    const demerit = student.demeritPoints || 0;

    const historyHeaders =
      '<tr>' +
        '<th style="width:6%;">ลำดับ</th>' +
        '<th style="width:20%;">วันเวลา</th>' +
        '<th>พฤติกรรม / รายละเอียด</th>' +
        '<th style="width:8%;">คะแนน</th>' +
        (opts.showTeacherName ? '<th style="width:25%;">ผู้บันทึก</th>' : '') +
      '</tr>';

    const colSpan = 4 + (opts.showTeacherName ? 1 : 0);

    let historyRows = '';
    if (!records || !records.length) {
      historyRows = '<tr><td colspan="' + colSpan + '" class="print-col-center">ไม่มีประวัติการบันทึกพฤติกรรมในช่วงเวลาดังกล่าว</td></tr>';
    } else {
      historyRows = records.map(function (rec, idx) {
        const desc = rec.detail && rec.detail !== rec.title
          ? '<strong>' + escapeHtml(rec.title) + '</strong><br><span>' + escapeHtml(rec.detail) + '</span>'
          : '<strong>' + escapeHtml(rec.title || '-') + '</strong>';
        const ptsText = rec.points > 0 ? '+' + rec.points : String(rec.points);

        return (
          '<tr>' +
            '<td class="print-col-center">' + (idx + 1) + '</td>' +
            '<td class="print-col-date">' + escapeHtml(rec.displayDate || '-') + '</td>' +
            '<td>' + desc + '</td>' +
            '<td class="print-col-num">' + escapeHtml(ptsText) + '</td>' +
            (opts.showTeacherName ? '<td class="print-col-teacher">' + escapeHtml(rec.teacher || '-') + '</td>' : '') +
          '</tr>'
        );
      }).join('');
    }

    const logoUrl = String(CONFIG.SCHOOL_LOGO_URL || '').trim();
    const logoHtml = logoUrl
      ? '<img class="print-logo" src="' + escapeHtml(logoUrl) + '" alt="ตรา' + escapeHtml(CONFIG.SCHOOL_NAME) + '">'
      : '';

    return (
      '<section class="print-report-sheet">' +
        '<div class="print-header">' +
          logoHtml +
          '<h1 class="print-doc-title">' + escapeHtml(CONFIG.REPORT_TITLE) + '</h1>' +
          '<p class="print-school-name">' + escapeHtml(CONFIG.SCHOOL_NAME) + ' ' + escapeHtml(CONFIG.SCHOOL_SUBTITLE) + '</p>' +
        '</div>' +

        '<table class="print-meta-grid">' +
          '<tr>' +
            '<td class="print-meta-label">ชื่อ - นามสกุล:</td>' +
            '<td class="print-meta-val">' + escapeHtml(student.fullName || '-') + '</td>' +
            '<td class="print-meta-label">รหัสประจำตัว:</td>' +
            '<td class="print-meta-val">' + escapeHtml(student.studentId || '-') + '</td>' +
          '</tr>' +
          '<tr>' +
            '<td class="print-meta-label">ระดับชั้น:</td>' +
            '<td class="print-meta-val">' + escapeHtml(formatGradeRoom(student.grade, student.room)) + '</td>' +
            '<td class="print-meta-label">วันที่พิมพ์รายงาน:</td>' +
            '<td class="print-meta-val">' + escapeHtml(printedAt) + '</td>' +
          '</tr>' +
          '<tr>' +
            '<td class="print-meta-label">ช่วงวันที่ที่สรุป:</td>' +
            '<td colspan="3">' + escapeHtml(dateRangeLabel || 'ทั้งหมด') + '</td>' +
          '</tr>' +
        '</table>' +

        '<table class="print-summary-table">' +
          '<thead>' +
            '<tr>' +
              '<th>คะแนนตั้งต้น</th>' +
              '<th>คะแนนความดี (+)</th>' +
              '<th>คะแนนที่ถูกตัด (-)</th>' +
              '<th>คะแนนคงเหลือสุทธิ</th>' +
              '<th>สถานะพฤติกรรม</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' +
            '<tr>' +
              '<td>' + escapeHtml(String(baseScore)) + '</td>' +
              '<td>' + escapeHtml(formatSignedPoints(merit, true)) + '</td>' +
              '<td>' + escapeHtml(String(demerit)) + '</td>' +
              '<td><strong>' + escapeHtml(String(student.netScore)) + '</strong></td>' +
              '<td class="print-' + st.className + '">' + escapeHtml(st.label) + '</td>' +
            '</tr>' +
          '</tbody>' +
        '</table>' +

        '<h2 class="print-section-title">รายละเอียดประวัติพฤติกรรม (จำนวน ' + (records ? records.length : 0) + ' รายการ)</h2>' +
        '<table class="print-history-table">' +
          '<thead>' + historyHeaders + '</thead>' +
          '<tbody>' + historyRows + '</tbody>' +
        '</table>' +

        '<div class="print-signatures">' +
          '<div class="sig-box">' +
            '<p class="sig-line">ลงชื่อ............................................</p>' +
            '<p class="sig-paren">(....................................................)</p>' +
            '<p class="sig-role">ครูประจำชั้น</p>' +
          '</div>' +
          '<div class="sig-box">' +
            '<p class="sig-line">ลงชื่อ............................................</p>' +
            '<p class="sig-paren">(....................................................)</p>' +
            '<p class="sig-role">ฝ่ายกิจการนักเรียน</p>' +
          '</div>' +
          '<div class="sig-box">' +
            '<p class="sig-line">ลงชื่อ............................................</p>' +
            '<p class="sig-paren">(....................................................)</p>' +
            '<p class="sig-role">ผู้ปกครองนักเรียน</p>' +
          '</div>' +
          '<div class="sig-box">' +
            '<p class="sig-line">ลงชื่อ............................................</p>' +
            '<p class="sig-paren">(....................................................)</p>' +
            '<p class="sig-role">ผู้อำนวยการ' + escapeHtml(CONFIG.SCHOOL_NAME) + '</p>' +
          '</div>' +
        '</div>' +
      '</section>'
    );
  }

  // =========================================================================
  // Photo Lightbox Modal
  // =========================================================================
  function openPhotoModal(url, title, caption) {
    if (!isSafeUrl(url)) return;
    el.photoModalTitle.textContent = title || 'รูปภาพหลักฐาน';
    el.photoModalImg.src = url;
    el.photoModalCaption.textContent = caption || '';
    el.photoModalLink.href = url;
    el.photoModalLink.hidden = url.startsWith('data:');

    if (typeof el.photoModal.showModal === 'function') {
      el.photoModal.showModal();
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  function setupDialogLightDismissFallback() {
    if (typeof HTMLDialogElement === 'undefined') return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = function (e, dialog) {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    document.querySelectorAll('dialog[closedby="any"]').forEach(function (dialog) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', function (e) {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener('pointerup', function (e) {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    });
  }

  // =========================================================================
  // Utilities
  // =========================================================================
  function getStatusMeta(netScore) {
    const score = Number(netScore) || 0;
    if (score >= CONFIG.SCORE_THRESHOLDS.NORMAL) {
      return { key: 'normal', label: 'ปกติ', className: 'status-normal' };
    }
    if (score >= CONFIG.SCORE_THRESHOLDS.WARNING) {
      return { key: 'warning', label: 'เฝ้าระวัง', className: 'status-warning' };
    }
    return { key: 'critical', label: 'ต้องดูแลพิเศษ', className: 'status-critical' };
  }

  function filterRecordsByType(records, type) {
    if (type === 'all') return records;
    return records.filter(function (r) { return r.type === type; });
  }

  function formatGradeRoom(grade, room) {
    const g = String(grade || '').trim();
    const r = String(room || '').trim();
    if (!g && !r) return '-';
    if (!r) return g;
    if (g.indexOf('/') !== -1) return g;
    return g + '/' + r;
  }

  function formatSignedPoints(num, forcePlusZero) {
    const n = Number(num) || 0;
    if (n > 0) return '+' + n;
    if (n === 0 && forcePlusZero) return '+0';
    return String(n);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toIsoDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function getTodayIso() {
    return toIsoDate(new Date());
  }

  function getLocalDateTimeInputValue(d) {
    return toIsoDate(d) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatThaiFullDate(date) {
    return date.getDate() + ' ' + THAI_MONTHS_FULL[date.getMonth()] + ' ' + (date.getFullYear() + 543);
  }

  function formatIsoToThaiShort(iso) {
    if (!iso) return '';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    const y = parseInt(parts[0], 10) + 543;
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    return d + ' ' + (THAI_MONTHS_SHORT[m] || '') + ' ' + y;
  }

  function formatIsoToThaiFull(iso) {
    if (!iso) return '-';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const weekdays = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
    return weekdays[d.getDay()] + 'ที่ ' + d.getDate() + ' ' + THAI_MONTHS_FULL[d.getMonth()] + ' พ.ศ. ' + (d.getFullYear() + 543);
  }

  function formatDateRangeLabel(startIso, endIso, filterType) {
    let range = 'ทั้งหมด';
    if (startIso && endIso) range = formatIsoToThaiShort(startIso) + ' ถึง ' + formatIsoToThaiShort(endIso);
    else if (startIso) range = 'ตั้งแต่ ' + formatIsoToThaiShort(startIso);
    else if (endIso) range = 'ถึง ' + formatIsoToThaiShort(endIso);

    if (filterType === 'merit') range += ' (เฉพาะความดี)';
    else if (filterType === 'demerit') range += ' (เฉพาะความผิด)';
    return range;
  }

  function truncateText(str, maxLen) {
    const s = String(str || '');
    return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
  }

  function showError(targetEl, msg) {
    targetEl.textContent = msg;
    targetEl.hidden = false;
  }

  function saveSession(session) {
    try { sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session)); } catch (e) {}
  }

  function loadSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function clearSession() {
    try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch (e) {}
  }

  function isSafeUrl(url) {
    const str = String(url || '').trim();
    return /^https?:\/\//i.test(str) || /^data:image\/(svg\+xml|png|jpeg|webp);/i.test(str);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  // =========================================================================
  // Built-in Mock Data (ทดสอบได้ครบทุกฟีเจอร์รวมทั้งบันทึกและรายงานส่ง LINE)
  // =========================================================================
  function createMockPhotoSvg(label, bgHex) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">' +
      '<rect width="640" height="400" fill="' + bgHex + '"/>' +
      '<rect x="28" y="28" width="584" height="344" rx="16" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="3" stroke-dasharray="10 8"/>' +
      '<text x="320" y="185" fill="#ffffff" font-family="sans-serif" font-size="26" font-weight="bold" text-anchor="middle">ภาพหลักฐานจำลอง (Mock Photo)</text>' +
      '<text x="320" y="228" fill="#ffffff" fill-opacity="0.92" font-family="sans-serif" font-size="20" text-anchor="middle">' + label + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  const MOCK_DROPDOWNS = {
    demerit: [
      { label: 'การแต่งกายผิดระเบียบของโรงเรียน / ทรงผมผิดระเบียบ (-5)', cleanTitle: 'การแต่งกายผิดระเบียบของโรงเรียน / ทรงผมผิดระเบียบ', points: 5 },
      { label: 'ไม่เข้าร่วมกิจกรรมหน้าเสาธง (-5)', cleanTitle: 'ไม่เข้าร่วมกิจกรรมหน้าเสาธง', points: 5 },
      { label: 'เข้าห้องเรียนช้าโดยไม่มีเหตุอันควรเกิน 15 นาที (-5)', cleanTitle: 'เข้าห้องเรียนช้าโดยไม่มีเหตุอันควรเกิน 15 นาที', points: 5 },
      { label: 'ไม่ทำเวร 5ส ตามเขตรับผิดชอบ (-5)', cleanTitle: 'ไม่ทำเวร 5ส ตามเขตรับผิดชอบ', points: 5 },
      { label: 'นำโทรศัพท์มาโรงเรียนโดยไม่ได้รับอนุญาต (-5)', cleanTitle: 'นำโทรศัพท์มาโรงเรียนโดยไม่ได้รับอนุญาต', points: 5 },
      { label: 'กลั่นแกล้ง หรือรังแกผู้ที่อ่อนแอกว่า (-10)', cleanTitle: 'กลั่นแกล้ง หรือรังแกผู้ที่อ่อนแอกว่า', points: 10 },
      { label: 'หลบหนีออกนอกบริเวณโรงเรียน (-20)', cleanTitle: 'หลบหนีออกนอกบริเวณโรงเรียน', points: 20 },
      { label: 'ทะเลาะวิวาท หรือชกต่อย ทำร้ายร่างกายผู้อื่น (-20)', cleanTitle: 'ทะเลาะวิวาท หรือชกต่อย ทำร้ายร่างกายผู้อื่น', points: 20 }
    ],
    merit: [
      { label: 'เก็บเงินได้ (เพิ่ม 5 คะแนน)', cleanTitle: 'เก็บเงินได้ (เพิ่ม 5 คะแนน)', points: 5 },
      { label: 'ช่วยเหลือกิจกรรมต่าง ๆ ที่จัดขึ้นภายในโรงเรียน (เพิ่ม 5 คะแนน)', cleanTitle: 'ช่วยเหลือกิจกรรมต่าง ๆ ที่จัดขึ้นภายในโรงเรียน (เพิ่ม 5 คะแนน)', points: 5 },
      { label: 'มีจิตสาธารณะ (เพิ่ม 5 คะแนน)', cleanTitle: 'มีจิตสาธารณะ (เพิ่ม 5 คะแนน)', points: 5 },
      { label: 'เป็นตัวแทนของโรงเรียนเข้าร่วมการแข่งขันกีฬา/ประกวดนอกโรงเรียน (เพิ่ม 10 คะแนน)', cleanTitle: 'เป็นตัวแทนของโรงเรียนเข้าร่วมการแข่งขันกีฬา/ประกวดนอกโรงเรียน (เพิ่ม 10 คะแนน)', points: 10 },
      { label: 'มีการแต่งกายและความประพฤติเรียบร้อยตลอดภาคเรียน (เพิ่ม 10 คะแนน)', cleanTitle: 'มีการแต่งกายและความประพฤติเรียบร้อยตลอดภาคเรียน (เพิ่ม 10 คะแนน)', points: 10 }
    ]
  };

  const MOCK_RAW_STUDENTS = [
    { studentId: '1436', fullName: 'เด็กชายธนกฤต ใจดี', grade: 'ป.6', room: '' },
    { studentId: '1674', fullName: 'เด็กหญิงปวีณา รักเรียน', grade: 'ม.2', room: '1' },
    { studentId: '1502', fullName: 'เด็กชายศุภกร เก่งกล้า', grade: 'ม.3', room: '1' },
    { studentId: '1208', fullName: 'เด็กหญิงนภัสสร สดใส', grade: 'ป.4', room: '' },
    { studentId: '1105', fullName: 'เด็กชายภูมิพัฒน์ มีสุข', grade: 'อ.2', room: '' },
    { studentId: '1321', fullName: 'เด็กหญิงกัญญารัตน์ พากเพียร', grade: 'ป.5', room: '' },
    { studentId: '1589', fullName: 'เด็กชายวรเมธ สุขสันต์', grade: 'ม.1', room: '1' },
    { studentId: '1490', fullName: 'เด็กหญิงอริสา มั่นคง', grade: 'ม.3', room: '2' }
  ];

  const todayIsoMock = getTodayIso();
  const todayBeParts = todayIsoMock.split('-');
  const todayBeStrMock = todayBeParts[2] + '-' + todayBeParts[1] + '-' + (parseInt(todayBeParts[0], 10) + 543) + ' 08:20';

  const mockStoreRecords = [
    {
      id: '101', studentId: '1436', title: 'ช่วยเหลือกิจกรรมต่าง ๆ ที่จัดขึ้นภายในโรงเรียน (เพิ่ม 5 คะแนน)',
      detail: 'ช่วยครูจัดห้องสมุดและเก็บขยะบริเวณโรงเรียน', points: 10, type: 'merit',
      teacher: 'ครูสมชาย ใจซื่อ', imageUrl: createMockPhotoSvg('จิตอาสาจัดห้องสมุด (+10)', '#15803d'),
      isoDate: todayIsoMock, displayDate: formatIsoToThaiShort(todayIsoMock) + ' 08:20 น.', timestamp: Date.now() - 3600000
    },
    {
      id: '103', studentId: '1674', title: 'การแต่งกายผิดระเบียบของโรงเรียน / ทรงผมผิดระเบียบ',
      detail: 'ไม่สวมรองเท้านักเรียนตามระเบียบ', points: -15, type: 'demerit',
      teacher: 'ครูสมชาย ใจซื่อ', imageUrl: createMockPhotoSvg('ตรวจระเบียบเครื่องแต่งกาย (-15)', '#b45309'),
      isoDate: todayIsoMock, displayDate: formatIsoToThaiShort(todayIsoMock) + ' 08:15 น.', timestamp: Date.now() - 4000000
    },
    {
      id: '104', studentId: '1674', title: 'ไม่ทำเวร 5ส ตามเขตรับผิดชอบ',
      detail: 'ไม่ได้ทำความสะอาดเขตรับผิดชอบตอนเช้า', points: -10, type: 'demerit',
      teacher: 'ครูนงนุช พงศ์ไพร', imageUrl: '',
      isoDate: '2026-09-02', displayDate: '2 ก.ย. 2569 14:25 น.', timestamp: new Date(2026, 8, 2, 14, 25).getTime()
    },
    {
      id: '106', studentId: '1502', title: 'ทะเลาะวิวาท หรือชกต่อย ทำร้ายร่างกายผู้อื่น',
      detail: 'มีปากเสียงและผลักเพื่อนบริเวณสนามกีฬา เชิญผู้ปกครองรับทราบแล้ว', points: -30, type: 'demerit',
      teacher: 'ครูสมชาย ใจซื่อ', imageUrl: createMockPhotoSvg('บันทึกเหตุการณ์ฝ่ายปกครอง (-30)', '#b91c1c'),
      isoDate: '2026-09-12', displayDate: '12 ก.ย. 2569 13:40 น.', timestamp: new Date(2026, 8, 12, 13, 40).getTime()
    },
    {
      id: '107', studentId: '1502', title: 'หลบหนีออกนอกบริเวณโรงเรียน',
      detail: 'ออกนอกโรงเรียนคาบบ่ายโดยไม่ขออนุญาต', points: -20, type: 'demerit',
      teacher: 'ครูนงนุช พงศ์ไพร', imageUrl: '',
      isoDate: '2026-09-01', displayDate: '1 ก.ย. 2569 11:15 น.', timestamp: new Date(2026, 8, 1, 11, 15).getTime()
    },
    {
      id: '108', studentId: '1208', title: 'เก็บเงินได้ (เพิ่ม 5 คะแนน)',
      detail: 'เก็บเงินส่งคืนครูเวรประจำวัน', points: 5, type: 'merit',
      teacher: 'ครูวิไลวรรณ สายทอง', imageUrl: '',
      isoDate: todayIsoMock, displayDate: formatIsoToThaiShort(todayIsoMock) + ' 12:10 น.', timestamp: Date.now() - 1800000
    }
  ];

  function summarizeMockStudent(student, records) {
    let meritPoints = 0, demeritPoints = 0;
    records.forEach(function (r) {
      if (r.points > 0) meritPoints += r.points;
      else if (r.points < 0) demeritPoints += r.points;
    });
    const netScore = CONFIG.BASE_SCORE + meritPoints + demeritPoints;
    return {
      studentId: student.studentId,
      fullName: student.fullName,
      grade: student.grade,
      room: student.room,
      baseScore: CONFIG.BASE_SCORE,
      meritPoints: meritPoints,
      demeritPoints: demeritPoints,
      netScore: netScore,
      recordCount: records.length,
      status: getStatusMeta(netScore).key
    };
  }

  function mockApiHandler(action, payload) {
    if (action === 'getPublicStudentReport') {
      const sid = String(payload.studentId || '').trim();
      const student = MOCK_RAW_STUDENTS.find(function (s) { return s.studentId === sid; });
      if (!student) return { ok: false, message: 'ไม่พบข้อมูลรหัสประจำตัวนี้' };
      const studentRecords = mockStoreRecords
        .filter(function (r) { return r.studentId === sid; })
        .sort(function (a, b) { return b.timestamp - a.timestamp; });
      return {
        ok: true,
        student: summarizeMockStudent(student, studentRecords),
        records: studentRecords
      };
    }

    if (action === 'login') {
      const u = String(payload.username || '').trim();
      const p = String(payload.password || '').trim();
      if ((u === 'admin' || u === 'teacher') && p === '1234') {
        return {
          ok: true,
          token: 'mock-session-token-6h',
          username: u,
          displayName: u === 'admin' ? 'ครูทัชชกร แก้วคำปา' : 'ครูวิไลวรรณ สายทอง',
          img: '',
          isAdmin: u === 'admin'
        };
      }
      return { ok: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง (ทดสอบแอดมิน: admin / 1234 หรือ ครูทั่วไป: teacher / 1234)' };
    }

    if (action === 'getDashboardData') {
      if (!payload.token) return { ok: false, code: 'UNAUTHORIZED', message: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' };
      const students = MOCK_RAW_STUDENTS.map(function (s) {
        const recs = mockStoreRecords.filter(function (r) { return r.studentId === s.studentId; });
        return summarizeMockStudent(s, recs);
      });
      return {
        ok: true,
        generatedAt: new Date().toISOString(),
        students: students,
        records: mockStoreRecords.slice().sort(function (a, b) { return b.timestamp - a.timestamp; }),
        dropdowns: MOCK_DROPDOWNS
      };
    }

    if (action === 'addBehaviorRecords') {
      if (!payload.token) return { ok: false, code: 'UNAUTHORIZED', message: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' };
      const ids = Array.isArray(payload.studentIds) ? payload.studentIds : [];
      const type = payload.type === 'merit' ? 'merit' : 'demerit';
      const pts = Math.abs(Number(payload.points) || 0);
      const signed = type === 'merit' ? pts : -pts;
      const dtParts = String(payload.actionDate || getLocalDateTimeInputValue(new Date())).split('T');
      const isoDate = dtParts[0] || getTodayIso();
      const timeStr = (dtParts[1] || '16:00').slice(0, 5);
      const created = [];
      const baseId = Date.now();

      ids.forEach(function (sid, i) {
        const rec = {
          id: String(baseId + i),
          studentId: String(sid),
          title: payload.title || '',
          detail: payload.detail || '',
          points: signed,
          type: type,
          teacher: (state.session && state.session.displayName) || 'ครูทัชชกร แก้วคำปา',
          imageUrl: payload.photoBase64 || '',
          isoDate: isoDate,
          displayDate: formatIsoToThaiShort(isoDate) + ' ' + timeStr + ' น.',
          timestamp: new Date(isoDate + 'T' + timeStr + ':00').getTime()
        };
        mockStoreRecords.unshift(rec);
        created.push(rec);
      });

      return { ok: true, savedCount: created.length, records: created, imageUrl: payload.photoBase64 || '' };
    }

    return { ok: false, message: 'ไม่พบ action ที่ร้องขอ' };
  }

  init();
})();
