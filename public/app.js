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
  const minHeight = 320;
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
      applyHeight(window.innerHeight - 48);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      applyHeight(chatHeight + (event.key === "ArrowUp" ? 40 : -40));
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
          $("#submit-drill-btn").style.background = "var(--primary)";
          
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
let activeSpeechButton = null;

function getTutorVoice() {
  const voices = window.speechSynthesis.getVoices();
  const englishVoices = voices.filter((voice) => /^en(?:[-_]|$)/i.test(voice.lang));
  const feminineVoiceName = /\b(female\d*|f[1-5]|woman|grandma|grandmother|mother|mom|zira|aria|jenny|samantha|victoria|karen|tessa|ava|allison|susan|serena|moira|hazel|eva|michelle|ana|emma|olivia|mia|natasha|siri|google us english)\b/i;
  return englishVoices.find((voice) => feminineVoiceName.test(`${voice.name} ${voice.voiceURI}`)) || null;
}

function addMessage(role, text, sources = []) { 
  const chatLog = $("#chat-log"); 
  const row = document.createElement("div"); 
  row.className = `message ${role}`; 

  if (role !== "error") {
    const label = document.createElement("span");
    label.className = "message-label";
    label.textContent = role === "user" ? "You" : "AI Tutor";
    row.append(label);
  }
  
  const bubble = document.createElement("div");
  bubble.className = "chat-bubble"; 
  renderMarkdown(bubble, text); 
  row.append(bubble);

  if (role === "tutor" || role === "assistant") {
    const speakButton = document.createElement("button");
    speakButton.className = "message-speak";
    speakButton.type = "button";
    speakButton.textContent = "Read aloud";
    speakButton.setAttribute("aria-label", "Read tutor response aloud");
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      speakButton.disabled = true;
      speakButton.title = "Read aloud is not supported in this browser.";
    } else {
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
    }
    row.append(speakButton);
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
  
  const chatLog = $("#chat-log"), answerInput = $("#answer-input"), sendAnswer = $("#send-answer"), voiceInput = $("#voice-input"), anotherHint = $("#another-hint"), chatProgress = $("#chat-progress"), chatStatus = $("#chat-status");
  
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
      if (i < state.hintCount) span.style.background = "var(--primary)"; 
      else span.style.background = "var(--line)";
      span.style.height = "6px"; span.style.flex = "1"; span.style.borderRadius = "10px";
      chatProgress.append(span); 
    }
    anotherHint.disabled = state.hintCount >= 4 || state.busy;
  };
  updateHints();
  
  $("#answer-form").addEventListener("submit", (e) => { e.preventDefault(); sendChat(answerInput.value, "chat"); });
  let recorder = null;
  let mediaStream = null;
  let recordingChunks = [];
  let recordingTimeout = null;
  voiceInput.addEventListener("click", async () => {
    if (state.busy) return;
    if (recorder?.state === "recording") {
      recorder.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      chatStatus.textContent = "Voice input is not supported in this browser. You can type your question instead.";
      return;
    }

    voiceInput.disabled = true;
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
        chatStatus.textContent = "Microphone recording failed. Please try again.";
        if (recorder.state === "recording") recorder.stop();
      };
      recorder.onstop = async () => {
        if (recordingTimeout) clearTimeout(recordingTimeout);
        mediaStream?.getTracks().forEach((track) => track.stop());
        mediaStream = null;
        voiceInput.classList.remove("is-recording");
        voiceInput.setAttribute("aria-label", "Start voice input");
        voiceInput.title = "Start voice input";
        voiceInput.disabled = true;
        sendAnswer.disabled = true;

        if (recordingFailed) {
          voiceInput.disabled = state.busy;
          sendAnswer.disabled = state.busy;
          return;
        }

        const audio = new Blob(recordingChunks, { type: recorder.mimeType || "audio/webm" });
        if (!audio.size) {
          chatStatus.textContent = "No audio was recorded. Please try again.";
          voiceInput.disabled = state.busy;
          sendAnswer.disabled = state.busy;
          return;
        }

        chatStatus.textContent = "Transcribing your recording...";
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
            chatStatus.textContent = "No speech was recognized. Please try again or type your question.";
            return;
          }
          answerInput.value = [answerInput.value.trim(), result.transcript.trim()].filter(Boolean).join(" ");
          answerInput.focus();
          chatStatus.textContent = "Transcription added. Review it before sending.";
        } catch (error) {
          chatStatus.textContent = error.message || "Voice transcription failed. Please try again.";
        } finally {
          voiceInput.disabled = state.busy;
          sendAnswer.disabled = state.busy;
        }
      };

      recorder.start();
      voiceInput.disabled = false;
      voiceInput.classList.add("is-recording");
      voiceInput.setAttribute("aria-label", "Stop voice recording");
      voiceInput.title = "Stop voice recording";
      sendAnswer.disabled = true;
      chatStatus.textContent = "Recording... Select the microphone again to stop.";
      recordingTimeout = setTimeout(() => {
        if (recorder?.state === "recording") recorder.stop();
      }, 60000);
    } catch (error) {
      mediaStream?.getTracks().forEach((track) => track.stop());
      mediaStream = null;
      voiceInput.disabled = state.busy;
      chatStatus.textContent = error.name === "NotAllowedError"
        ? "Allow microphone access in your browser to use voice input."
        : "Could not start the microphone. Check your browser permissions and try again.";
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
  }
}

async function initReview() {
  if (!state.topic || !state.steps.length) {
    window.location.assign("/");
    return;
  }

  const answer = $("#review-answer");
  const submit = $("#submit-review");
  const back = $("#back-to-roadmap");
  const status = $("#review-status");
  const step = state.steps[state.activeStep];

  $("#review-course-context").textContent = `${getSubjectLabel(state.subject)} · ${state.level || "Class level not set"} · ${state.topic}`;
  $("#review-title").textContent = `Submit step ${state.activeStep + 1}: what you learned`;
  $("#review-step").textContent = step;

  if (Array.isArray(state.reviewPassed) && state.reviewPassed[state.activeStep]) {
    answer.disabled = true;
    submit.disabled = true;
    status.className = "review-result success";
    status.textContent = "This step's compulsory review has already passed.";
  }

  back.addEventListener("click", () => window.location.assign("/roadmap"));

  submit.addEventListener("click", async () => {
    const attempt = answer.value.trim();
    if (!attempt) {
      status.className = "review-result error";
      status.textContent = "Please submit an explanation or completed attempt.";
      answer.focus();
      return;
    }

    submit.disabled = true;
    answer.disabled = true;
    status.className = "review-result pending";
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
        status.className = "review-result success";
        status.innerHTML = "";
        const feedback = document.createElement("p");
        feedback.textContent = `Review passed. ${result.reply}`;
        const continueButton = document.createElement("button");
        continueButton.type = "button";
        continueButton.className = "btn btn-primary";
        continueButton.textContent = "Continue to Step Drill";
        continueButton.addEventListener("click", () => window.location.assign("/roadmap"));
        status.append(feedback, continueButton);
      } else {
        status.className = "review-result error";
        status.textContent = `Not passed yet. ${result.reply} Correct your submission and try again.`;
      }
    } catch (error) {
      status.className = "review-result error";
      status.textContent = `Review could not be completed: ${error.message}`;
    } finally {
      submit.disabled = false;
      answer.disabled = false;
      if (state.reviewPassed?.[state.activeStep]) {
        submit.disabled = true;
        answer.disabled = true;
      }
    }
  });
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