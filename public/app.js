const page = document.body.dataset.page;
const $ = (sel) => document.querySelector(sel);

let state = JSON.parse(localStorage.getItem("study-guide-state") || "null") || {
  subject: "computer_studies", level: "JSS1", topic: "", steps: [], 
  activeStep: 0, history: [], hintCount: 1, busy: false,
  reviewPassed: [], drillQuestionHistory: []
};
if (state.subject === "english") state.subject = "english_language";
if (!Array.isArray(state.drillQuestionHistory)) state.drillQuestionHistory = [];

const COURSES_KEY = "study-guide-courses";
const SUBJECT_PREFERENCE_KEY = "study-guide-subject";

function getSubjectLabel(subject) {
  if (subject === "english" || subject === "english_language") return "English Language";
  if (subject === "computer_studies") return "Computer Studies";
  const subjectLabels = {
    mathematics: "Mathematics",
    basic_science: "Basic Science",
    basic_technology: "Basic Technology",
    social_studies: "Social Studies",
    civic_education: "Civic Education",
    agricultural_science: "Agricultural Science",
    business_studies: "Business Studies",
    biology: "Biology",
    chemistry: "Chemistry",
    physics: "Physics",
    economics: "Economics",
    government: "Government",
    literature_in_english: "Literature in English",
    geography: "Geography"
  };
  if (subjectLabels[subject]) return subjectLabels[subject];
  return subject || "General Studies";
}

function normalizeDrillQuestion(question) {
  return String(question || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function getSavedCourses() {
  const courses = JSON.parse(localStorage.getItem(COURSES_KEY) || "[]");
  return Array.isArray(courses) ? courses : [];
}

function saveCurrentCourse() {
  if (!state.topic || !Array.isArray(state.steps) || state.steps.length === 0) return;
  if (!state.courseId) {
    state.courseId = globalThis.crypto?.randomUUID?.()
      || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  const courses = getSavedCourses();
  const course = { ...state, busy: false, updatedAt: new Date().toISOString() };
  const existingIndex = courses.findIndex((savedCourse) => savedCourse.courseId === course.courseId);
  if (existingIndex === -1) courses.unshift(course);
  else courses[existingIndex] = course;
  localStorage.setItem(COURSES_KEY, JSON.stringify(courses));
}

function saveState() {
  saveCurrentCourse();
  localStorage.setItem("study-guide-state", JSON.stringify(state));
}

function renderSavedCourses() {
  const list = $("#saved-course-list");
  if (!list) return;

  const courses = getSavedCourses().sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
  const searchTerm = $("#saved-course-search").value.trim().toLowerCase();
  const visibleCourses = searchTerm
    ? courses.filter((course) => [
      course.topic,
      getSubjectLabel(course.subject),
      course.level
    ].some((value) => String(value || "").toLowerCase().includes(searchTerm)))
    : courses;
  $("#course-library-count").textContent = searchTerm
    ? `${visibleCourses.length} of ${courses.length} lessons`
    : `${courses.length} ${courses.length === 1 ? "lesson" : "lessons"}`;
  list.replaceChildren();

  if (courses.length === 0) {
    const empty = document.createElement("p");
    empty.className = "course-library-empty";
    empty.textContent = "No saved lessons yet. Create a lesson to add your first one.";
    list.appendChild(empty);
    return;
  }

  if (visibleCourses.length === 0) {
    const empty = document.createElement("p");
    empty.className = "course-library-empty";
    empty.textContent = "No saved lessons match your search.";
    list.appendChild(empty);
    return;
  }

  visibleCourses.forEach((course) => {
    const card = document.createElement("article");
    card.className = "saved-course-item";

    const details = document.createElement("div");
    details.className = "saved-course-details";
    const title = document.createElement("h3");
    title.textContent = course.topic || "Untitled lesson";
    const meta = document.createElement("p");
    const subject = getSubjectLabel(course.subject);
    meta.textContent = `${subject} · ${course.level || "Class level not set"} · ${course.steps.length} steps`;
    details.append(title, meta);

    const progressTrack = document.createElement("div");
    progressTrack.className = "saved-course-progress";
    progressTrack.setAttribute("role", "progressbar");
    progressTrack.setAttribute("aria-label", `Progress for ${course.topic || "saved lesson"}`);
    progressTrack.setAttribute("aria-valuemin", "0");
    progressTrack.setAttribute("aria-valuemax", "100");
    const progress = document.createElement("span");
    const percent = Math.min(100, Math.max(0, Math.round((course.activeStep / course.steps.length) * 100)));
    progressTrack.setAttribute("aria-valuenow", String(percent));
    progressTrack.setAttribute("aria-valuetext", `${percent}% complete`);
    progress.style.width = `${percent}%`;
    progressTrack.appendChild(progress);

    const actions = document.createElement("div");
    actions.className = "saved-course-actions";
    const openButton = document.createElement("button");
    openButton.className = "saved-course-open";
    openButton.type = "button";
    openButton.dataset.courseAction = "open";
    openButton.dataset.courseId = course.courseId;
    openButton.textContent = state.courseId === course.courseId ? "Continue" : "Open lesson";
    const removeButton = document.createElement("button");
    removeButton.className = "saved-course-remove";
    removeButton.type = "button";
    removeButton.dataset.courseAction = "remove";
    removeButton.dataset.courseId = course.courseId;
    removeButton.setAttribute("aria-label", `Remove ${course.topic || "untitled lesson"}`);
    removeButton.textContent = "Remove";
    actions.append(openButton, removeButton);

    card.append(details, progressTrack, actions);
    list.appendChild(card);
  });
}

function renderDashboardOverview() {
  const courses = getSavedCourses();
  const completedSteps = courses.reduce((total, course) => {
    const stepCount = Array.isArray(course.steps) ? course.steps.length : 0;
    return total + Math.min(Math.max(Number(course.activeStep) || 0, 0), stepCount);
  }, 0);
  const completedReviews = courses.reduce((total, course) => (
    total + (Array.isArray(course.reviewPassed) ? course.reviewPassed.length : 0)
  ), 0);
  const completedLessons = courses.filter((course) => (
    Array.isArray(course.steps) && course.steps.length > 0
    && (Number(course.activeStep) || 0) >= course.steps.length
  )).length;

  $("#dashboard-stat-lessons").textContent = String(courses.length);
  $("#dashboard-stat-steps").textContent = String(completedSteps);
  $("#dashboard-stat-reviews").textContent = String(completedReviews);
  $("#dashboard-stat-completed").textContent = String(completedLessons);

  const level = $("#class-level")?.value || state.level || "JSS1";
  $("#dashboard-class-label").textContent = `${level} learner`;
  $("#dashboard-stat-level").textContent = level;

  const progressList = $("#dashboard-progress-list");
  progressList.replaceChildren();
  if (courses.length === 0) {
    const empty = document.createElement("p");
    empty.className = "dashboard-empty-state";
    empty.textContent = "Your lesson progress will appear here after you create a lesson.";
    progressList.appendChild(empty);
    return;
  }

  courses
    .slice()
    .sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0))
    .slice(0, 4)
    .forEach((course) => {
      const stepCount = Array.isArray(course.steps) ? course.steps.length : 0;
      const completed = Math.min(Math.max(Number(course.activeStep) || 0, 0), stepCount);
      const percent = stepCount ? Math.round((completed / stepCount) * 100) : 0;
      const row = document.createElement("div");
      row.className = "dashboard-progress-row";

      const details = document.createElement("div");
      details.className = "dashboard-progress-details";
      const title = document.createElement("strong");
      title.textContent = course.topic || "Untitled lesson";
      const metadata = document.createElement("span");
      metadata.textContent = `${getSubjectLabel(course.subject)} · ${course.level || "Class not set"} · ${completed}/${stepCount} steps`;
      details.append(title, metadata);

      const track = document.createElement("div");
      track.className = "dashboard-progress-track";
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-label", `${course.topic || "Lesson"} progress`);
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      track.setAttribute("aria-valuenow", String(percent));
      track.setAttribute("aria-valuetext", `${percent}% complete`);
      const fill = document.createElement("span");
      fill.style.width = `${percent}%`;
      track.appendChild(fill);

      const value = document.createElement("span");
      value.className = "dashboard-progress-value";
      value.textContent = `${percent}%`;
      row.append(details, track, value);
      progressList.appendChild(row);
    });
}

// --- PERFECT MARKDOWN PARSER USING MARKED.JS ---
function renderMarkdown(container, markdown) {
  container.classList.add("markdown-body");
  // Parse the markdown into HTML using marked.js
  container.innerHTML = marked.parse(String(markdown));
}

function initTutorSidebarResizer() {
  const resizer = $("#tutor-sidebar-resizer");
  const sidebar = $(".sidebar");
  const minWidth = 164;
  const maxWidth = 360;
  const widthKey = "study-guide-tutor-sidebar-width";
  const layoutKey = "study-guide-tutor-sidebar-layout";
  const savedWidth = Number(localStorage.getItem(widthKey));
  const currentLayout = localStorage.getItem(layoutKey) === "full-labels-v1";
  let sidebarWidth = currentLayout && Number.isFinite(savedWidth) && savedWidth >= minWidth && savedWidth <= maxWidth
    ? savedWidth
    : minWidth;
  localStorage.setItem(layoutKey, "full-labels-v1");
  if (!currentLayout) localStorage.setItem(widthKey, String(sidebarWidth));

  const applyWidth = (width) => {
    sidebarWidth = Math.max(minWidth, Math.min(maxWidth, width));
    document.documentElement.style.setProperty("--sidebar-width", `${sidebarWidth}px`);
    sidebar.classList.toggle("is-compact", sidebarWidth <= 120);
    resizer.setAttribute("aria-valuenow", String(sidebarWidth));
  };

  applyWidth(sidebarWidth);

  resizer.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    resizer.setPointerCapture(event.pointerId);
    document.body.style.userSelect = "none";

    const onPointerMove = (moveEvent) => applyWidth(moveEvent.clientX);
    const onPointerUp = () => {
      resizer.removeEventListener("pointermove", onPointerMove);
      resizer.removeEventListener("pointerup", onPointerUp);
      resizer.removeEventListener("pointercancel", onPointerUp);
      document.body.style.userSelect = "";
      localStorage.setItem("study-guide-tutor-sidebar-width", String(sidebarWidth));
    };

    resizer.addEventListener("pointermove", onPointerMove);
    resizer.addEventListener("pointerup", onPointerUp);
    resizer.addEventListener("pointercancel", onPointerUp);
  });

  resizer.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    applyWidth(sidebarWidth + (event.key === "ArrowLeft" ? -20 : 20));
    localStorage.setItem("study-guide-tutor-sidebar-width", String(sidebarWidth));
  });
}

function initTutorChatResizer() {
  const resizer = $("#tutor-chat-resizer");
  const mainContent = $(".main-content");
  const root = document.documentElement;
  const savedWidth = Number(localStorage.getItem("study-guide-tutor-chat-width"));
  let chatWidth = Number.isFinite(savedWidth) && savedWidth > 0 && savedWidth <= 100
    ? savedWidth
    : 100;

  const getBounds = () => {
    const styles = getComputedStyle(mainContent);
    const paddingLeft = parseFloat(styles.paddingLeft);
    const contentWidth = mainContent.clientWidth - paddingLeft - parseFloat(styles.paddingRight);
    return {
      left: mainContent.getBoundingClientRect().left + paddingLeft,
      width: contentWidth,
      min: Math.min(1, 320 / contentWidth) * 100
    };
  };

  const applyWidth = (width) => {
    const bounds = getBounds();
    chatWidth = Math.max(bounds.min, Math.min(100, width));
    root.style.setProperty("--tutor-chat-width", `${chatWidth}%`);
    resizer.setAttribute("aria-valuemin", String(Math.round(bounds.min)));
    resizer.setAttribute("aria-valuenow", String(Math.round(chatWidth)));
  };

  applyWidth(chatWidth);

  resizer.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    resizer.setPointerCapture(event.pointerId);
    document.body.style.userSelect = "none";

    const onPointerMove = (moveEvent) => {
      const bounds = getBounds();
      applyWidth(((moveEvent.clientX - bounds.left) / bounds.width) * 100);
    };
    const onPointerUp = () => {
      resizer.removeEventListener("pointermove", onPointerMove);
      resizer.removeEventListener("pointerup", onPointerUp);
      resizer.removeEventListener("pointercancel", onPointerUp);
      document.body.style.userSelect = "";
      localStorage.setItem("study-guide-tutor-chat-width", String(chatWidth));
    };

    resizer.addEventListener("pointermove", onPointerMove);
    resizer.addEventListener("pointerup", onPointerUp);
    resizer.addEventListener("pointercancel", onPointerUp);
  });

  resizer.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    applyWidth(chatWidth + (event.key === "ArrowLeft" ? -5 : 5));
    localStorage.setItem("study-guide-tutor-chat-width", String(chatWidth));
  });
}

function initTutorChatHeightResizer() {
  const resizer = $("#tutor-chat-height-resizer");
  const chat = $("#tutor-chat-panel");
  const root = document.documentElement;
  const minHeight = 400;
  let chatHeight = Number(localStorage.getItem("study-guide-tutor-chat-height"));

  const maxHeight = () => Math.max(minHeight, window.innerHeight * 3);
  const applyHeight = (height) => {
    chatHeight = Math.max(minHeight, Math.min(maxHeight(), height));
    root.style.setProperty("--tutor-chat-height", `${chatHeight}px`);
    resizer.setAttribute("aria-valuemax", String(Math.round(maxHeight())));
    resizer.setAttribute("aria-valuenow", String(Math.round(chatHeight)));
  };

  if (Number.isFinite(chatHeight) && chatHeight >= minHeight) applyHeight(chatHeight);
  else applyHeight(chat.getBoundingClientRect().height);

  resizer.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    resizer.setPointerCapture(event.pointerId);
    document.body.style.userSelect = "none";

    const onPointerMove = (moveEvent) => {
      applyHeight(moveEvent.clientY - chat.getBoundingClientRect().top);
    };
    const onPointerUp = () => {
      resizer.removeEventListener("pointermove", onPointerMove);
      resizer.removeEventListener("pointerup", onPointerUp);
      resizer.removeEventListener("pointercancel", onPointerUp);
      document.body.style.userSelect = "";
      localStorage.setItem("study-guide-tutor-chat-height", String(chatHeight));
    };

    resizer.addEventListener("pointermove", onPointerMove);
    resizer.addEventListener("pointerup", onPointerUp);
    resizer.addEventListener("pointercancel", onPointerUp);
  });

  resizer.addEventListener("keydown", (event) => {
    if (event.key === "Home") {
      event.preventDefault();
      applyHeight(window.innerHeight - 60);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      applyHeight(chatHeight + (event.key === "ArrowUp" ? 60 : -60));
    } else {
      return;
    }
    localStorage.setItem("study-guide-tutor-chat-height", String(chatHeight));
  });
}

async function requestTutor({ mode, message, history }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120000);
  let response;
  try {
    response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: state.subject,
        level: state.level,
        topic: state.topic,
        mode,
        message,
        history
      }),
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Tutor request timed out after 2 minutes. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }

  const result = await response.json(); 
  if (!response.ok || result.error) throw new Error(result.error || "Request failed"); 
  return result;
}

// --- INIT HOME ---
function initHome() {
  saveState();
  renderSavedCourses();

  const subjectSelect = $("#subject-select");
  const classSelect = $("#class-level");
  const savedSubject = localStorage.getItem(SUBJECT_PREFERENCE_KEY);
  const preferredSubject = savedSubject || state.subject;
  subjectSelect.value = preferredSubject === "english" ? "english_language" : preferredSubject;
  if (!subjectSelect.value) subjectSelect.value = "computer_studies";
  classSelect.value = state.level || "JSS1";
  const topicInput = $("#topic");
  const updateTopicPlaceholder = () => {
    const placeholders = {
      computer_studies: "e.g. Spreadsheet formulas",
      english_language: "e.g. Prepositions",
      mathematics: "e.g. Quadratic equations",
      basic_science: "e.g. The digestive system",
      basic_technology: "e.g. Energy conversion",
      social_studies: "e.g. National integration",
      civic_education: "e.g. Fundamental human rights",
      agricultural_science: "e.g. Crop production",
      business_studies: "e.g. Record keeping",
      biology: "e.g. Cell structure",
      chemistry: "e.g. Chemical bonding",
      physics: "e.g. Newton's laws of motion",
      economics: "e.g. Demand and supply",
      government: "e.g. Arms of government",
      literature_in_english: "e.g. Poetry analysis",
      geography: "e.g. Map reading"
    };
    topicInput.placeholder = placeholders[subjectSelect.value] || "e.g. Enter a syllabus topic";
  };
  updateTopicPlaceholder();
  renderDashboardOverview();
  $("#saved-course-search").addEventListener("input", renderSavedCourses);
  const homeStatus = $("#home-status");
  const setHomeStatus = (message, type = "") => {
    homeStatus.textContent = message;
    homeStatus.className = `status-message${type ? ` ${type}` : ""}`;
  };
  subjectSelect.addEventListener("change", () => {
    localStorage.setItem(SUBJECT_PREFERENCE_KEY, subjectSelect.value);
    updateTopicPlaceholder();
  });
  classSelect.addEventListener("change", renderDashboardOverview);

  $("#saved-course-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-course-action]");
    if (!button) return;

    const courseId = button.dataset.courseId;
    if (button.dataset.courseAction === "open") {
      const course = getSavedCourses().find((savedCourse) => savedCourse.courseId === courseId);
      if (!course) return;
      state = { ...course, busy: false };
      saveState();
      window.location.assign("/roadmap");
      return;
    }

    if (button.dataset.courseAction === "remove") {
      const remainingCourses = getSavedCourses().filter((course) => course.courseId !== courseId);
      localStorage.setItem(COURSES_KEY, JSON.stringify(remainingCourses));
      if (state.courseId === courseId) {
        state = { ...state, courseId: null, topic: "", steps: [], activeStep: 0, history: [], hintCount: 1, busy: false, drillQuestionHistory: [] };
        saveState();
        window.location.reload();
        return;
      }
      renderSavedCourses();
      renderDashboardOverview();
    }
  });

  if (state.topic && state.steps.length > 0) {
    const percent = Math.min(100, Math.max(0, Math.round((state.activeStep / state.steps.length) * 100)));
    $("#active-course-card").hidden = false;
    $("#empty-course-card").hidden = true;
    $("#active-course-title").textContent = state.topic;
    $("#active-course-meta").textContent = `${getSubjectLabel(state.subject)} · ${state.level || "Class level not set"}`;
    $("#active-course-percent").textContent = `${percent}%`;
    $("#active-course-progress").style.width = `${percent}%`;
    const progressTrack = $("#active-course-progress").parentElement;
    progressTrack.setAttribute("aria-valuenow", String(percent));
    progressTrack.setAttribute("aria-valuetext", `${percent}% complete`);
    $("#active-course-step").textContent = `Currently on Step ${state.activeStep + 1} of ${state.steps.length}`;
    $("#resume-btn").addEventListener("click", () => window.location.assign("/roadmap"));
  } else {
    $("#active-course-card").hidden = true;
    $("#empty-course-card").hidden = false;
  }

  $("#start-learning").addEventListener("click", async () => {
    const topic = $("#topic").value.trim(); 
    if (!topic) { setHomeStatus("Enter a topic to create a lesson plan.", "error"); return; }
    
    saveState();
    state = { ...state, courseId: null, subject: subjectSelect.value, level: $("#class-level").value, topic, steps: [], activeStep: 0, history: [], hintCount: 1, reviewPassed: [], drillQuestionHistory: [] };
    saveState();
    setHomeStatus("Creating your lesson plan…", "pending");
    $("#start-learning").disabled = true;
    
    try {
      const res = await requestTutor({ mode: "roadmap", message: topic, history: [] });
      
      // FIXED: Safely extract steps without breaking markdown asterisks
      const rawLines = res.reply.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const extractedSteps = [];
      
      for (const line of rawLines) {
        // Only match lines that start with a number (1.) or bullet (- or *)
        const match = line.match(/^(?:\d+[.)]|[-*])\s+(.*)$/);
        if (match) {
          extractedSteps.push(match[1]); // Keep the content exactly as is
        }
      }

      // If we found at least 3 valid steps, use them. Otherwise, fallback to the raw lines.
      if (extractedSteps.length >= 3) {
        state.steps = extractedSteps.slice(0, 5);
      } else {
        state.steps = rawLines.slice(0, 5);
      }

      saveState(); 
      window.location.assign("/roadmap");
    } catch (e) { 
      setHomeStatus(`We couldn't create the lesson plan. ${e.message}`, "error");
      $("#start-learning").disabled = false; 
    }
  });
}

// --- INIT ROADMAP ---
async function initRoadmap() {
  if (!state.topic || state.steps.length === 0) { 
    $("#roadmap-empty").style.display = "block"; $("#roadmap-content").style.display = "none"; return; 
  }
  
  $("#roadmap-empty").style.display = "none"; $("#roadmap-content").style.display = "block";
  const courseLevel = state.level || "Class level not set";
  $("#roadmap-context").textContent = `${getSubjectLabel(state.subject)} · ${courseLevel} · ${state.topic}`;
  $("#roadmap-youtube-query").value = `${state.topic} ${getSubjectLabel(state.subject)} ${courseLevel} lesson`;
  const completedSteps = Math.min(state.steps.length, Math.max(0, state.activeStep));
  const roadmapPercent = Math.round((completedSteps / state.steps.length) * 100);
  $("#roadmap-progress-label").textContent = `${completedSteps} of ${state.steps.length} steps complete`;
  $("#roadmap-progress").setAttribute("aria-valuenow", String(roadmapPercent));
  $("#roadmap-progress").setAttribute("aria-valuetext", `${roadmapPercent}% complete`);
  $("#roadmap-progress-fill").style.width = `${roadmapPercent}%`;
  $("#print-roadmap").addEventListener("click", () => window.print());
  const stepList = $("#step-list"); stepList.innerHTML = "";
  
  state.steps.forEach((step, index) => {
    const isCompleted = index < state.activeStep;
    const isActive = index === state.activeStep;
    const isLocked = index > state.activeStep;
    
    const li = document.createElement("li"); 
    li.className = `step-item${isActive ? " active" : ""}${isCompleted ? " completed" : ""}${isLocked ? " locked" : ""}`;
    if (isActive) li.setAttribute("aria-current", "step");
    if (isLocked) li.setAttribute("aria-disabled", "true");
    
    const icon = document.createElement("div"); 
    icon.className = "step-icon"; 
    icon.textContent = isCompleted ? "✓" : index + 1;
    icon.setAttribute("aria-hidden", "true");
    
    const text = document.createElement("div"); 
    text.className = "step-text markdown-body"; 
    renderMarkdown(text, step); // Uses marked.js
    
    const stepStatus = document.createElement("span");
    stepStatus.className = "step-status";
    stepStatus.textContent = isCompleted ? "Complete" : isActive ? "Current" : "Locked";
    li.append(icon, text, stepStatus);
    stepList.append(li);
  });

  // Drill Logic
  $("#mark-complete-btn").addEventListener("click", () => {
    if (!Array.isArray(state.reviewPassed) || !state.reviewPassed[state.activeStep]) {
      saveState();
      window.location.assign("/review");
      return;
    }

    $("#drill-modal").style.display = "flex";
    $("#drill-questions").innerHTML = "<p style='text-align:center; color: var(--muted);'>Generating drill... (up to 25s)</p>";
    $("#drill-result").style.display = "none";
    $("#submit-drill-btn").style.display = "none";
    
    const currentStepText = state.steps[state.activeStep];
    const previousQuestions = state.drillQuestionHistory.slice(-30);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    fetch('/drill', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: currentStepText, subject: state.subject, level: state.level, previousQuestions }),
      signal: controller.signal
    })
    .then(async (r) => {
      clearTimeout(timeoutId);
      const result = await r.json();
      if (!r.ok) throw new Error(result.error || "Server error");
      return result;
    })
    .then(questions => {
      $("#drill-questions").innerHTML = "";
      if (!Array.isArray(questions) || questions.length !== 3) {
        $("#drill-questions").innerHTML = "<p style='color: #EF4444;'>Failed to load questions. Please try again.</p>";
        return;
      }

      const previousQuestionKeys = new Set(previousQuestions.map(normalizeDrillQuestion));
      const currentQuestionKeys = questions.map((question) => normalizeDrillQuestion(question.question));
      if (
        currentQuestionKeys.some((question) => !question || previousQuestionKeys.has(question))
        || new Set(currentQuestionKeys).size !== currentQuestionKeys.length
      ) {
        $("#drill-questions").innerHTML = "<p style='color: #EF4444;'>This drill repeated a previous question. Please try again.</p>";
        return;
      }

      state.drillQuestionHistory.push(...questions.map((question) => question.question));
      saveState();

      questions.forEach((q, i) => {
        const qDiv = document.createElement("div");
        const questionText = document.createElement("p");
        questionText.style.cssText = "font-weight: 600; font-size: 16px; margin-bottom: 12px;";
        questionText.textContent = `${i + 1}. ${q.question}`;
        qDiv.appendChild(questionText);
        const optsDiv = document.createElement("div");
        optsDiv.style.cssText = "display: flex; flex-direction: column; gap: 10px;";
        q.options.forEach(opt => {
          const label = document.createElement("label");
          label.style.cssText = "display: flex; align-items: center; gap: 10px; padding: 14px; border: 1px solid var(--line); border-radius: 8px; font-size: 15px; cursor: pointer; background: var(--bg);";
          const input = document.createElement("input");
          input.type = "radio";
          input.name = `q${i}`;
          input.value = opt;
          input.required = true;
          const optionText = document.createElement("span");
          optionText.textContent = opt;
          label.append(input, optionText);
          optsDiv.appendChild(label);
        });
        qDiv.appendChild(optsDiv);
        qDiv.dataset.answer = q.answer.trim(); 
        $("#drill-questions").appendChild(qDiv);
      });

      $("#submit-drill-btn").style.display = "block";
      $("#submit-drill-btn").textContent = "Submit Answers";
      
      $("#submit-drill-btn").onclick = () => {
        let correct = 0;
        let allSelected = true;
        const qDivs = document.querySelectorAll("#drill-questions > div");
        
        qDivs.forEach((div, i) => {
          const selected = document.querySelector(`input[name="q${i}"]:checked`);
          if (!selected) allSelected = false;
          if (selected && selected.value.trim() === div.dataset.answer) correct++;
        });
        
        $("#drill-result").style.display = "block";
        $("#drill-result").classList.remove("drill-result-success");
        
        if (!allSelected) {
          $("#drill-result").innerHTML = `<span style="color: #EF4444;">Please answer all questions.</span>`;
          return;
        }

        if (correct === qDivs.length) {
          const hasNextStep = state.activeStep < state.steps.length - 1;
          if (hasNextStep) {
            state.activeStep++;
            saveState();
            $("#drill-result").classList.add("drill-result-success");
            $("#drill-result").textContent = `🎉 Congratulations! You passed with ${correct}/${qDivs.length} correct. Step ${state.activeStep + 1} is unlocked.`;
            $("#submit-drill-btn").textContent = `Continue to Step ${state.activeStep + 1}`;
            $("#submit-drill-btn").onclick = () => window.location.reload();
          } else {
            state.activeStep = state.steps.length;
            saveState();
            $("#drill-result").classList.add("drill-result-success");
            $("#drill-result").textContent = `🎉 Congratulations! You passed with ${correct}/${qDivs.length} correct and completed the course!`;
            $("#submit-drill-btn").textContent = "Finish course";
            $("#submit-drill-btn").onclick = () => {
              state.topic = "";
              state.steps = [];
              state.activeStep = 0;
              state.history = [];
              state.reviewPassed = [];
              state.drillQuestionHistory = [];
              state.courseId = null;
              saveState();
              window.location.assign("/");
            };
          }
        } else {
          $("#drill-result").innerHTML = `<span style="color: #EF4444;">You got ${correct}/${qDivs.length}. You must pass to proceed.</span>`;
          $("#submit-drill-btn").textContent = "Review with AI Tutor";

          $("#submit-drill-btn").onclick = () => {
            state.history.push({ 
              role: "user", 
              content: `I just failed the drill for the step: "${state.steps[state.activeStep]}". Can you please explain this specific concept to me again in simpler terms?` 
            });
            saveState();
            window.location.assign("/tutor");
          };
        }
      };
    })
    .catch(err => {
      clearTimeout(timeoutId);
      $("#drill-questions").textContent = err.name === "AbortError"
        ? "Drill generation timed out. Please try again."
        : err.message || "Unable to reach the drill service. Check your connection and try again.";
    });
  });

  // Resources
  try {
    $("#resource-list").innerHTML = "<p style='font-size:14px; color:var(--muted);'>Searching Google for links...</p>";
    const res = await fetch(`/resources?subject=${state.subject}&level=${state.level}&topic=${encodeURIComponent(state.topic)}`);
    const resources = await res.json();
    const list = $("#resource-list"); list.innerHTML = "";
    
    if (Array.isArray(resources) && resources.length > 0) {
      resources.forEach(r => {
        const a = document.createElement("a");
        a.href = r.url; a.target = "_blank"; a.rel = "noopener noreferrer";
        a.className = "resource-link";
        const title = document.createElement("strong");
        title.textContent = r.title;
        const url = document.createElement("span");
        url.textContent = r.url;
        const reason = document.createElement("small");
        reason.textContent = r.reason || "";
        a.append(title, url, reason);
        list.appendChild(a);
      });
    } else {
      list.innerHTML = "<p style='font-size:14px; color:var(--muted);'>No specific links found for this topic.</p>";
    }
  } catch (e) {
    $("#resource-list").innerHTML = "<p style='font-size:14px; color:#EF4444;'>Could not load resources.</p>";
  }

  $("#start-tutor").addEventListener("click", () => {
    if (state.history.length === 0) state.pendingQuizStart = true;
    saveState(); window.location.assign("/tutor");
  });
}

// --- INIT TUTOR ---
function initVoiceInput({ button, input, status, canStart, onLockChange }) {
  let recorder = null;
  let mediaStream = null;
  let recordingChunks = [];
  let recordingTimeout = null;

  const setRecording = (recording) => {
    button.classList.toggle("is-recording", recording);
    const label = recording ? "Stop voice recording" : "Start voice input";
    button.setAttribute("aria-label", label);
    button.title = label;
  };

  button.addEventListener("click", async () => {
    if (button.disabled) return;
    if (recorder?.state === "recording") {
      recorder.stop();
      return;
    }
    if (canStart && !canStart()) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      status.textContent = "Voice input is not supported in this browser. You can type instead.";
      return;
    }

    button.disabled = true;
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = typeof MediaRecorder.isTypeSupported === "function"
        ? ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type))
        : "";
      recorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
      recordingChunks = [];
      let recordingFailed = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) recordingChunks.push(event.data);
      };
      recorder.onerror = () => {
        recordingFailed = true;
        status.textContent = "Microphone recording failed. Please try again.";
        if (recorder.state === "recording") recorder.stop();
      };
      recorder.onstop = async () => {
        if (recordingTimeout) clearTimeout(recordingTimeout);
        mediaStream?.getTracks().forEach((track) => track.stop());
        mediaStream = null;
        setRecording(false);
        button.disabled = true;
        onLockChange?.(true);

        if (recordingFailed) {
          button.disabled = false;
          onLockChange?.(false);
          return;
        }

        const audio = new Blob(recordingChunks, { type: recorder.mimeType || "audio/webm" });
        if (!audio.size) {
          status.textContent = "No audio was recorded. Please try again.";
          button.disabled = false;
          onLockChange?.(false);
          return;
        }

        status.textContent = "Transcribing your recording...";
        try {
          const response = await fetch("/transcribe", {
            method: "POST",
            headers: { "Content-Type": audio.type || "audio/webm" },
            body: audio
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error || "Voice transcription failed. Please try again.");
          if (typeof result.transcript !== "string") throw new Error("The transcription service returned an invalid response.");
          if (!result.transcript.trim()) {
            status.textContent = "No speech was recognized. Please try again or type instead.";
            return;
          }
          input.value = [input.value.trim(), result.transcript.trim()].filter(Boolean).join(" ");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.focus();
          status.textContent = "Transcription added. Review it before sending.";
        } catch (error) {
          status.textContent = error.message || "Voice transcription failed. Please try again.";
        } finally {
          button.disabled = false;
          onLockChange?.(false);
        }
      };

      recorder.start();
      button.disabled = false;
      setRecording(true);
      onLockChange?.(true);
      status.textContent = "Recording... Select the microphone again to stop.";
      recordingTimeout = setTimeout(() => {
        if (recorder?.state === "recording") recorder.stop();
      }, 60000);
    } catch (error) {
      mediaStream?.getTracks().forEach((track) => track.stop());
      mediaStream = null;
      button.disabled = false;
      status.textContent = error.name === "NotAllowedError"
        ? "Allow microphone access in your browser to use voice input."
        : "Could not start the microphone. Check your browser permissions and try again.";
    }
  });
}

let activeSpeechButton = null;

function getTutorVoice() {
  const voices = window.speechSynthesis.getVoices();
  const englishVoices = voices.filter((voice) => /^en(?:[-_]|$)/i.test(voice.lang));
  const feminineVoiceName = /\b(female\d*|f[1-5]|woman|grandma|grandmother|mother|mom|zira|aria|jenny|samantha|victoria|karen|tessa|ava|allison|susan|serena|moira|hazel|eva|michelle|ana|emma|olivia|mia|natasha|siri|google us english)\b/i;
  return englishVoices.find((voice) => feminineVoiceName.test(`${voice.name} ${voice.voiceURI}`)) || null;
}

function createSpeakButton(bubble) {
  const speakButton = document.createElement("button");
  speakButton.className = "message-speak";
  speakButton.type = "button";
  speakButton.textContent = "Read aloud";
  speakButton.setAttribute("aria-label", "Read tutor response aloud");
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    speakButton.disabled = true;
    speakButton.title = "Read aloud is not supported in this browser.";
    return speakButton;
  }
  speakButton.addEventListener("click", () => {
    if (activeSpeechButton === speakButton) {
      window.speechSynthesis.cancel();
      activeSpeechButton = null;
      speakButton.textContent = "Read aloud";
      speakButton.setAttribute("aria-label", "Read tutor response aloud");
      return;
    }

    if (activeSpeechButton) {
      activeSpeechButton.textContent = "Read aloud";
      activeSpeechButton.setAttribute("aria-label", "Read tutor response aloud");
    }
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(bubble.textContent.trim());
    utterance.lang = document.documentElement.lang || "en-US";
    utterance.pitch = 1.15;
    utterance.rate = 0.95;
    const voice = getTutorVoice();
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    activeSpeechButton = speakButton;
    speakButton.textContent = "Stop audio";
    speakButton.setAttribute("aria-label", "Stop reading aloud");
    const resetButton = () => {
      if (activeSpeechButton !== speakButton) return;
      activeSpeechButton = null;
      speakButton.textContent = "Read aloud";
      speakButton.setAttribute("aria-label", "Read tutor response aloud");
    };
    utterance.onend = resetButton;
    utterance.onerror = resetButton;
    window.speechSynthesis.speak(utterance);
  });
  return speakButton;
}

function addMessage(role, text, sources = []) {
  const chatLog = $("#chat-log");
  const row = document.createElement("div");
  row.className = `message ${role}`;

  const bubble = document.createElement("div");
  bubble.className = "chat-bubble"; 
  renderMarkdown(bubble, text); 
  row.append(bubble);

  if (role === "tutor" || role === "assistant") {
    row.append(createSpeakButton(bubble));
  }

  if (sources && sources.length > 0) {
    const sourceContainer = document.createElement("div");
    sourceContainer.className = "message-sources";
    const label = document.createElement("span");
    label.className = "message-sources-label";
    label.textContent = "Helpful sources";
    sourceContainer.appendChild(label);
    
    sources.forEach(s => {
      const link = document.createElement("a");
      link.href = s.url; link.target = "_blank"; link.rel = "noopener noreferrer";
      link.textContent = s.title;
      sourceContainer.appendChild(link);
    });
    row.appendChild(sourceContainer);
  }
  
  chatLog.append(row); chatLog.scrollTop = chatLog.scrollHeight; 
}

async function initTutor() {
  state.busy = false; 
  if (!state.topic) { window.location.assign("/"); return; }
  $("#tutor-context").textContent = `${getSubjectLabel(state.subject)} · ${state.level || "Class level not set"}`;
  
  const chatLog = $("#chat-log"), answerInput = $("#answer-input"), sendAnswer = $("#send-answer"), voiceInput = $("#voice-input"), anotherHint = $("#another-hint"), findVideos = $("#find-videos"), chatProgress = $("#chat-progress"), chatStatus = $("#chat-status");
  
  if (state.history.length > 0) {
    state.history.forEach(msg => addMessage(msg.role === 'user' ? 'user' : 'tutor', msg.content));
    const lastMsg = state.history[state.history.length - 1];
    if (lastMsg && lastMsg.role === 'user' && lastMsg.content.includes("failed the drill")) {
      const msgToSend = lastMsg.content;
      state.history.pop(); 
      sendChat(msgToSend, "chat", false); 
    }
  } else {
    const activeStep = state.steps[state.activeStep] || state.topic;
    addMessage("tutor", `Hi! I'm your AI study tutor. We're learning **${state.topic}**, starting with this step: *"${activeStep}"*.\n\nWhat would you like to understand first?`);
  }
  
  answerInput.disabled = false; sendAnswer.disabled = false; if ($("#check-attempt")) $("#check-attempt").disabled = false; 
  if ($("#check-attempt") && Array.isArray(state.reviewPassed) && state.reviewPassed[state.activeStep]) {
    $("#check-attempt").textContent = "Review passed";
    $("#check-attempt").disabled = true;
  }
  
  const updateHints = () => {
    chatProgress.innerHTML = ""; 
    chatProgress.setAttribute("aria-valuenow", String(Math.min(4, Math.max(0, state.hintCount))));
    for (let i = 0; i < 4; i++) {
      const span = document.createElement("span");
      span.style.background = i < state.hintCount ? "#101112" : "#e5e7eb";
      chatProgress.append(span);
    }
    anotherHint.disabled = state.hintCount >= 4 || state.busy;
  };
  updateHints();

  const addVideoResults = (data) => {
    const row = document.createElement("div");
    row.className = "message tutor";
    const bubble = document.createElement("div");
    bubble.className = "chat-bubble chat-video-bubble";

    const intro = document.createElement("p");
    intro.className = "chat-video-intro";
    bubble.append(intro);

    const videos = Array.isArray(data.videos) ? data.videos : [];
    if (videos.length) {
      intro.textContent = `Video lessons for ${state.topic} (${getSubjectLabel(state.subject)}, ${state.level || "your class"}):`;
      const frameSlot = document.createElement("div");
      frameSlot.className = "chat-video-frame";
      frameSlot.hidden = true;
      const list = document.createElement("div");
      list.className = "chat-video-list";

      videos.forEach((video) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "video-card chat-video-card";

        const thumb = document.createElement("img");
        thumb.src = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
        thumb.alt = "";
        thumb.loading = "lazy";

        const copy = document.createElement("span");
        copy.className = "video-card-copy";
        const title = document.createElement("strong");
        title.textContent = video.title;
        const meta = document.createElement("small");
        meta.textContent = "YouTube";
        copy.append(title, meta);

        card.append(thumb, copy);
        card.addEventListener("click", () => {
          frameSlot.innerHTML = "";
          frameSlot.style.backgroundImage = `url("https://i.ytimg.com/vi/${video.id}/hqdefault.jpg")`;
          frameSlot.style.backgroundSize = "cover";
          frameSlot.style.backgroundPosition = "center";
          const frame = document.createElement("iframe");
          frame.src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&autoplay=1&playsinline=1`;
          frame.title = video.title;
          frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
          frame.allowFullscreen = true;
          frame.loading = "eager";
          frame.referrerPolicy = "strict-origin-when-cross-origin";
          frameSlot.append(frame);
          frameSlot.hidden = false;
          list.querySelectorAll(".video-card").forEach((item) => {
            item.classList.toggle("active", item === card);
          });
          frameSlot.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        list.append(card);
      });

      bubble.append(frameSlot, list);
    } else {
      intro.textContent = data.reason === "unavailable"
        ? "Video search is temporarily unavailable. You can search YouTube directly:"
        : `I couldn't find video lessons for ${state.topic} right now. Try different words or search YouTube directly:`;
      const link = document.createElement("a");
      link.className = "panel-text-link";
      link.href = data.searchUrl || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${state.topic} ${state.level || ""} lesson`)}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Search on YouTube ↗";
      bubble.append(link);
    }

    row.append(bubble);
    chatLog.append(row);
    chatLog.scrollTop = chatLog.scrollHeight;
  };

  findVideos.addEventListener("click", async () => {
    if (state.busy) return;
    state.busy = true;
    findVideos.disabled = true;
    anotherHint.disabled = true;
    sendAnswer.disabled = true;
    voiceInput.disabled = true;
    chatStatus.innerHTML = '<span class="typing-indicator"><i></i><i></i><i></i><span>Finding videos</span></span>';

    try {
      const params = new URLSearchParams({
        subject: state.subject,
        level: state.level || "",
        topic: state.topic
      });
      const response = await fetch(`/video-search?${params}`);
      if (!response.ok) throw new Error("Video search failed. Please try again.");
      addVideoResults(await response.json());
    } catch (error) {
      addMessage("error", `Could not find videos: ${error.message}`);
    } finally {
      state.busy = false;
      findVideos.disabled = false;
      anotherHint.disabled = state.hintCount >= 4;
      sendAnswer.disabled = false;
      voiceInput.disabled = false;
      chatStatus.textContent = "";
    }
  });

  $("#answer-form").addEventListener("submit", (e) => { e.preventDefault(); sendChat(answerInput.value, "chat"); });
  initVoiceInput({
    button: voiceInput,
    input: answerInput,
    status: chatStatus,
    canStart: () => !state.busy,
    onLockChange: (locked) => {
      sendAnswer.disabled = locked || state.busy;
    }
  });
  const suggestions = $("#chat-suggestions");
  if (suggestions) {
    suggestions.addEventListener("click", (event) => {
      const button = event.target.closest("[data-prompt]");
      if (!button || state.busy) return;
      answerInput.value = button.dataset.prompt;
      answerInput.focus();
    });
  }
  if ($("#check-attempt")) $("#check-attempt").addEventListener("click", async () => {
    window.location.assign("/review");
  });
  anotherHint.addEventListener("click", async () => { 
    if (state.hintCount >= 4) return;
    const lastAiMessage = state.history.filter(m => m.role === 'assistant').slice(-1)[0]?.content || state.steps[state.activeStep];
    const gotHint = await sendChat(`I need a hint for: "${lastAiMessage.substring(0, 100)}..."`, "hint_ladder", true); 
    if (gotHint) { state.hintCount++; updateHints(); saveState(); }
  });
}

async function sendChat(message, mode, showUser = true) {
  if (!message || !message.trim() || state.busy) return; 
  if (showUser) addMessage("user", message); 
  state.busy = true; 
  $("#send-answer").disabled = true; $("#voice-input").disabled = true; $("#another-hint").disabled = true;
  if ($("#find-videos")) $("#find-videos").disabled = true;
  $("#chat-status").innerHTML = '<span class="typing-indicator"><i></i><i></i><i></i><span>Thinking</span></span>';
  $("#answer-input").value = "";
  
  try { 
    const activeStepContext = state.steps[state.activeStep] || state.topic;
    const res = await requestTutor({ mode, message: `[Current Lesson Step: ${activeStepContext}]\n\nStudent says: ${message}`, history: state.history }); 
    if (!res.reply) throw new Error("Empty response");
    addMessage("tutor", res.reply, res.sources); 
    state.history.push({ role: "user", content: message }, { role: "assistant", content: res.reply }); 
    saveState(); 
    return res;
  } catch (e) { 
    addMessage("error", "Error: " + e.message); 
    return false; 
  } finally { 
    state.busy = false; 
    $("#send-answer").disabled = false; $("#voice-input").disabled = false;
    $("#chat-status").textContent = ""; 
    if ($("#another-hint")) $("#another-hint").disabled = state.hintCount >= 4;
    if ($("#find-videos")) $("#find-videos").disabled = false;
  }
}

async function initReview() {
  if (!state.topic || !state.steps.length) {
    window.location.assign("/");
    return;
  }

  const form = $("#review-form");
  const answer = $("#review-answer");
  const submit = $("#submit-review");
  const voice = $("#review-voice");
  const back = $("#back-to-roadmap");
  const status = $("#review-status");
  const log = $("#review-log");
  const step = state.steps[state.activeStep];

  $("#review-course-context").textContent = `${getSubjectLabel(state.subject)} · ${state.level || "Class level not set"} · ${state.topic}`;

  const addReviewMessage = (role, text) => {
    const row = document.createElement("div");
    row.className = `message ${role}`;
    const bubble = document.createElement("div");
    bubble.className = "chat-bubble";
    renderMarkdown(bubble, text);
    row.append(bubble);
    if (role === "tutor") row.append(createSpeakButton(bubble));
    log.append(row);
    log.scrollTop = log.scrollHeight;
    return row;
  };

  const addContinueButton = (row) => {
    const continueButton = document.createElement("button");
    continueButton.type = "button";
    continueButton.className = "btn btn-primary review-continue";
    continueButton.textContent = "Continue to Step Drill";
    continueButton.addEventListener("click", () => window.location.assign("/roadmap"));
    row.append(continueButton);
  };

  const setBusy = (busy) => {
    submit.disabled = busy;
    voice.disabled = busy;
    answer.disabled = busy;
  };

  addReviewMessage(
    "tutor",
    `**Submit step ${state.activeStep + 1}: ${step}**\n\nExplain the concept in your own words or paste your completed attempt. I'll check it before you move on.`
  );

  const alreadyPassed = Array.isArray(state.reviewPassed) && state.reviewPassed[state.activeStep];
  if (alreadyPassed) {
    const passedRow = addReviewMessage("tutor", "This step's compulsory review has already passed.");
    addContinueButton(passedRow);
    setBusy(true);
  }

  const autoGrow = () => {
    answer.style.height = "auto";
    answer.style.height = `${Math.min(answer.scrollHeight, 140)}px`;
  };
  answer.addEventListener("input", autoGrow);
  answer.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!submit.disabled) form.requestSubmit();
    }
  });

  initVoiceInput({
    button: voice,
    input: answer,
    status,
    canStart: () => !submit.disabled,
    onLockChange: (locked) => {
      submit.disabled = locked || Boolean(state.reviewPassed?.[state.activeStep]);
    }
  });

  back.addEventListener("click", () => window.location.assign("/roadmap"));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const attempt = answer.value.trim();
    if (!attempt) {
      status.textContent = "Please write an explanation or completed attempt first.";
      answer.focus();
      return;
    }

    addReviewMessage("user", attempt);
    answer.value = "";
    autoGrow();
    setBusy(true);
    status.textContent = "The tutor is reviewing your work...";

    try {
      const result = await requestTutor({
        mode: "review_attempt",
        message: `[Current Lesson Step: ${step}]\n\nStudent submission: ${attempt}`,
        history: state.history
      });

      if (typeof result.passed !== "boolean") {
        throw new Error("The tutor returned an invalid review.");
      }

      if (!Array.isArray(state.reviewPassed)) state.reviewPassed = [];
      state.reviewPassed[state.activeStep] = result.passed;
      state.history.push(
        { role: "user", content: `Compulsory review submission for "${step}": ${attempt}` },
        { role: "assistant", content: result.reply }
      );
      saveState();

      if (result.passed) {
        const passedRow = addReviewMessage("tutor", `**Review passed.** ${result.reply}`);
        addContinueButton(passedRow);
      } else {
        addReviewMessage("tutor", `**Not passed yet.** ${result.reply}\n\nCorrect your submission and try again.`);
      }
    } catch (error) {
      addReviewMessage("error", `Review could not be completed: ${error.message}`);
    } finally {
      status.textContent = "";
      const passed = Boolean(state.reviewPassed?.[state.activeStep]);
      setBusy(passed);
      if (!passed) answer.focus();
    }
  });
}

const VIDEO_TOPIC_SUGGESTIONS = {
  computer_studies: ["Spreadsheet formulas", "Computer hardware", "Internet safety"],
  english_language: ["Prepositions", "Essay writing", "Direct and indirect speech"],
  mathematics: ["Quadratic equations", "Fractions and decimals", "Area and perimeter"],
  basic_science: ["The digestive system", "Photosynthesis", "States of matter"],
  basic_technology: ["Energy conversion", "Technical drawing", "Simple machines"],
  social_studies: ["National integration", "Nigerian culture", "Human rights"],
  civic_education: ["Fundamental human rights", "Democracy and elections", "Civic responsibilities"],
  agricultural_science: ["Crop production", "Soil types", "Livestock farming"],
  business_studies: ["Record keeping", "Bookkeeping", "Business communication"],
  biology: ["Cell structure", "Photosynthesis", "The human circulatory system"],
  chemistry: ["Chemical bonding", "Acids and bases", "The periodic table"],
  physics: ["Newton's laws of motion", "Electricity", "Waves and sound"],
  economics: ["Demand and supply", "Money and banking", "Market structures"],
  government: ["Arms of government", "Federalism", "The constitution"],
  literature_in_english: ["Poetry analysis", "Drama elements", "Literary devices"],
  geography: ["Map reading", "Climate and weather", "Erosion"]
};

function initVideos() {
  const form = $("#video-search-form");
  const subjectSelect = $("#video-subject");
  const levelSelect = $("#video-level");
  const topicInput = $("#video-topic");
  const status = $("#video-status");
  const searchLink = $("#video-search-link");
  const results = $("#video-results");
  const playerPanel = $("#video-player-panel");
  const player = $("#video-player");
  const playerTitle = $("#video-player-title");
  const playerLink = $("#video-player-link");
  const playerMeta = $("#video-player-meta");
  const quickTopics = $("#video-quick-topics");
  const recentSearches = $("#video-recent-searches");
  const emptyState = $("#video-empty-state");
  const resultsCount = $("#video-results-count");
  const RECENT_SEARCHES_KEY = "study-guide-recent-video-searches";

  const savedSubject = localStorage.getItem(SUBJECT_PREFERENCE_KEY);
  if (savedSubject && [...subjectSelect.options].some((option) => option.value === savedSubject)) {
    subjectSelect.value = savedSubject;
  } else if (state.subject && [...subjectSelect.options].some((option) => option.value === state.subject)) {
    subjectSelect.value = state.subject;
  }
  levelSelect.value = state.level || "JSS1";
  if (state.topic) topicInput.value = state.topic;

  let playerFrame = null;

  function getRecentSearches() {
    try {
      const entries = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || "[]");
      return Array.isArray(entries)
        ? entries
          .filter((entry) => entry && typeof entry.topic === "string" && entry.topic.trim())
          .slice(0, 5)
        : [];
    } catch {
      return [];
    }
  }

  function rememberSearch(topic, subject, level) {
    const entries = getRecentSearches().filter((entry) => (
      entry.topic.toLowerCase() !== topic.toLowerCase()
      || entry.subject !== subject
      || entry.level !== level
    ));
    entries.unshift({ topic, subject, level });
    try {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(entries.slice(0, 5)));
    } catch {
      // Browsers with storage disabled still get the rest of the page.
    }
  }

  function renderRecentSearches() {
    if (!recentSearches) return;
    const entries = getRecentSearches();
    recentSearches.replaceChildren();
    recentSearches.hidden = entries.length === 0;
    if (!entries.length) return;

    const label = document.createElement("span");
    label.className = "video-chip-label";
    label.textContent = "Recent";
    recentSearches.append(label);

    entries.forEach((entry) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "video-chip video-chip-recent";
      chip.textContent = entry.topic;
      chip.title = `${getSubjectLabel(entry.subject)} · ${entry.level}`;
      chip.setAttribute("aria-label", `Search again for ${entry.topic} in ${getSubjectLabel(entry.subject)}, ${entry.level}`);
      chip.addEventListener("click", () => {
        if ([...subjectSelect.options].some((option) => option.value === entry.subject)) {
          subjectSelect.value = entry.subject;
        }
        if ([...levelSelect.options].some((option) => option.value === entry.level)) {
          levelSelect.value = entry.level;
        }
        topicInput.value = entry.topic;
        renderQuickTopics();
        runSearch();
      });
      recentSearches.append(chip);
    });

    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "video-chip-clear";
    clear.textContent = "Clear";
    clear.addEventListener("click", () => {
      try {
        localStorage.removeItem(RECENT_SEARCHES_KEY);
      } catch {
        // Nothing to clean up if storage is unavailable.
      }
      renderRecentSearches();
    });
    recentSearches.append(clear);
  }

  function renderQuickTopics() {
    if (!quickTopics) return;
    quickTopics.replaceChildren();
    const label = document.createElement("span");
    label.className = "video-chip-label";
    label.textContent = "Try a topic";
    quickTopics.append(label);

    const topics = VIDEO_TOPIC_SUGGESTIONS[subjectSelect.value] || [];
    topics.forEach((topic) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "video-chip video-chip-topic";
      chip.textContent = topic;
      chip.addEventListener("click", () => {
        topicInput.value = topic;
        runSearch();
      });
      quickTopics.append(chip);
    });
  }

  function showSkeletons() {
    results.innerHTML = "";
    for (let index = 0; index < 6; index += 1) {
      const skeleton = document.createElement("div");
      skeleton.className = "video-skeleton";
      const thumb = document.createElement("div");
      thumb.className = "video-skeleton-thumb";
      const copy = document.createElement("div");
      copy.className = "video-skeleton-copy";
      const line = document.createElement("div");
      line.className = "video-skeleton-line";
      const shortLine = document.createElement("div");
      shortLine.className = "video-skeleton-line short";
      copy.append(line, shortLine);
      skeleton.append(thumb, copy);
      results.append(skeleton);
    }
  }

  const playVideo = (video, { scroll = true } = {}) => {
    const subjectLabel = getSubjectLabel(subjectSelect.value);
    if (playerMeta) {
      playerMeta.textContent = [subjectLabel, levelSelect.value, video.channel].filter(Boolean).join(" · ");
    }

    // Show the thumbnail immediately so the panel never looks stalled, and load
    // the player eagerly with autoplay so one click both selects and starts it.
    player.style.backgroundImage = `url("https://i.ytimg.com/vi/${video.id}/hqdefault.jpg")`;
    player.style.backgroundSize = "cover";
    player.style.backgroundPosition = "center";
    if (!playerFrame || !playerFrame.isConnected) {
      playerFrame = document.createElement("iframe");
      playerFrame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      playerFrame.allowFullscreen = true;
      playerFrame.loading = "eager";
      playerFrame.referrerPolicy = "strict-origin-when-cross-origin";
      player.append(playerFrame);
    }
    playerFrame.title = video.title;
    playerFrame.src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&autoplay=1&playsinline=1`;
    playerPanel.hidden = false;
    playerTitle.textContent = video.title;
    playerLink.href = video.url;
    results.querySelectorAll(".video-card").forEach((card) => {
      card.classList.toggle("active", card.dataset.videoId === video.id);
    });
    if (scroll) {
      playerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const renderSearchSuggestions = (suggestions) => {
    if (!Array.isArray(suggestions)) return;
    suggestions.forEach((suggestion) => {
      const card = document.createElement("a");
      card.className = "video-card video-card-link";
      card.href = suggestion.url;
      card.target = "_blank";
      card.rel = "noopener noreferrer";

      const icon = document.createElement("span");
      icon.className = "video-search-card-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "▶";

      const copy = document.createElement("span");
      copy.className = "video-card-copy";
      const title = document.createElement("strong");
      title.textContent = suggestion.label;
      const meta = document.createElement("small");
      meta.textContent = "Search on YouTube";
      copy.append(title, meta);

      card.append(icon, copy);
      results.append(card);
    });
  };

  const renderVideos = (data) => {
    results.innerHTML = "";
    if (data.searchUrl) {
      searchLink.href = data.searchUrl;
      searchLink.hidden = false;
    }

    if (!Array.isArray(data.videos) || data.videos.length === 0) {
      resultsCount.hidden = true;
      status.textContent = data.reason === "unavailable"
        ? "Video search is temporarily unavailable. Use one of these YouTube searches instead:"
        : `No videos were found for "${data.query}". Try different words, or use one of these YouTube searches:`;
      renderSearchSuggestions(data.suggestions);
      return;
    }

    status.textContent = `Found ${data.videos.length} video${data.videos.length === 1 ? "" : "s"} for "${data.query}".`;
    resultsCount.textContent = `${data.videos.length} video${data.videos.length === 1 ? "" : "s"}`;
    resultsCount.hidden = false;
    emptyState.hidden = true;

    data.videos.forEach((video, index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "video-card";
      card.dataset.videoId = video.id;
      card.style.animationDelay = `${Math.min(index, 8) * 45}ms`;

      const thumbWrap = document.createElement("span");
      thumbWrap.className = "video-thumb";

      const thumb = document.createElement("img");
      thumb.src = `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`;
      thumb.alt = "";
      thumb.loading = "lazy";
      thumb.decoding = "async";

      const playBadge = document.createElement("span");
      playBadge.className = "video-play-badge";
      playBadge.setAttribute("aria-hidden", "true");
      playBadge.textContent = "▶";

      const nowBadge = document.createElement("span");
      nowBadge.className = "video-now-badge";
      nowBadge.textContent = "Now playing";

      thumbWrap.append(thumb, playBadge, nowBadge);

      const copy = document.createElement("span");
      copy.className = "video-card-copy";
      const title = document.createElement("strong");
      title.textContent = video.title;
      const meta = document.createElement("small");
      meta.className = "video-card-channel";
      meta.textContent = [video.channel, levelSelect.value].filter(Boolean).join(" · ");
      copy.append(title, meta);

      card.append(thumbWrap, copy);
      card.addEventListener("click", () => playVideo(video));
      results.append(card);
    });

    playVideo(data.videos[0], { scroll: false });
  };

  async function runSearch() {
    const topic = topicInput.value.trim();
    const button = $("#video-search-btn");
    if (!topic) {
      status.textContent = "Enter a topic to search for videos.";
      topicInput.focus();
      return;
    }
    if (button.disabled) return;

    localStorage.setItem(SUBJECT_PREFERENCE_KEY, subjectSelect.value);
    rememberSearch(topic, subjectSelect.value, levelSelect.value);
    renderRecentSearches();

    button.disabled = true;
    status.textContent = "Searching YouTube for video lessons…";
    searchLink.hidden = true;
    resultsCount.hidden = true;
    emptyState.hidden = true;
    playerPanel.hidden = true;
    player.innerHTML = "";
    showSkeletons();

    try {
      const params = new URLSearchParams({
        subject: subjectSelect.value,
        level: levelSelect.value,
        topic
      });
      const response = await fetch(`/video-search?${params}`);
      if (!response.ok) throw new Error("Video search failed. Please try again.");
      renderVideos(await response.json());
    } catch (error) {
      results.innerHTML = "";
      status.textContent = error.message || "Video search failed. Please try again.";
      emptyState.hidden = false;
    } finally {
      button.disabled = false;
    }
  }

  subjectSelect.addEventListener("change", () => {
    localStorage.setItem(SUBJECT_PREFERENCE_KEY, subjectSelect.value);
    renderQuickTopics();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    runSearch();
  });

  renderRecentSearches();
  renderQuickTopics();
}

function initMobileNav() {
  const sidebar = $(".sidebar");
  const toggle = $("#mobile-nav-toggle");
  if (!sidebar || !toggle) return;

  const setOpen = (open) => {
    sidebar.classList.toggle("is-open", open);
    document.body.classList.toggle("nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  };

  toggle.addEventListener("click", () => {
    setOpen(toggle.getAttribute("aria-expanded") !== "true");
  });
  sidebar.querySelectorAll(".nav-item").forEach((link) => {
    link.addEventListener("click", () => setOpen(false));
  });
  document.addEventListener("click", (event) => {
    if (!sidebar.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      toggle.focus();
    }
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) setOpen(false);
  });
}

initMobileNav();
if (page === "home") initHome(); 
if (page === "roadmap") initRoadmap(); 
if (page === "tutor") initTutor();
if (page === "review") initReview();
if (page === "videos") initVideos();