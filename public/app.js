const page = document.body.dataset.page;
const $ = (sel) => document.querySelector(sel);

let state = JSON.parse(localStorage.getItem("study-guide-state") || "null") || {
  // CHANGED: slug is now digital_technology
  subject: "digital_technology", level: "JSS1", topic: "", steps: [], 
  activeStep: 0, history: [], hintCount: 1, busy: false,
  reviewPassed: [], drillQuestionHistory: []
};
if (state.subject === "english") state.subject = "english_language";
if (!Array.isArray(state.drillQuestionHistory)) state.drillQuestionHistory = [];

const COURSES_KEY = "study-guide-courses";
const SUBJECT_PREFERENCE_KEY = "study-guide-subject";

function initGlobalUI() {
  if (!document.getElementById("toast-container")) {
    const toastContainer = document.createElement("div");
    toastContainer.id = "toast-container";
    document.body.appendChild(toastContainer);
  }
  if (!document.getElementById("loading-overlay")) {
    const loader = document.createElement("div");
    loader.id = "loading-overlay";
    loader.className = "loading-overlay";
    loader.innerHTML = `
      <div class="loading-spinner"></div>
      <div class="loading-text" id="loading-text">Generating...</div>
    `;
    document.body.appendChild(loader);
  }
}
initGlobalUI();

function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  
  setTimeout(() => {
    toast.classList.add("fade-out");
    toast.addEventListener("animationend", () => toast.remove());
  }, 3000);
}

function showLoading(text = "Generating lesson plan...") {
  const overlay = document.getElementById("loading-overlay");
  document.getElementById("loading-text").textContent = text;
  overlay.classList.add("is-active");
}

function hideLoading() {
  document.getElementById("loading-overlay").classList.remove("is-active");
}

function getSubjectLabel(subject) {
  if (subject === "english" || subject === "english_language") return "English Language";
  // CHANGED: Handles digital_technology correctly
  if (subject === "digital_technology") return "Digital Technology";
  const subjectLabels = {
    mathematics: "Mathematics", basic_science: "Basic Science", basic_technology: "Basic Technology",
    social_studies: "Social Studies", civic_education: "Civic Education", agricultural_science: "Agricultural Science",
    business_studies: "Business Studies", biology: "Biology", chemistry: "Chemistry", physics: "Physics",
    economics: "Economics", government: "Government", literature_in_english: "Literature in English", geography: "Geography",
    commerce: "Commerce", financial_accounting: "Financial Accounting", data_processing: "Data Processing",
    christian_religious_studies: "Christian Religious Studies", islamic_studies: "Islamic Studies", further_mathematics: "Further Mathematics"
  };
  return subjectLabels[subject] || subject || "General Studies";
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
    state.courseId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
  $("#course-library-count").textContent = `${courses.length} ${courses.length === 1 ? "lesson" : "lessons"}`;
  list.replaceChildren();
  if (courses.length === 0) {
    list.innerHTML = `<p class="course-library-empty">No saved lessons yet. Create a lesson to add your first one.</p>`;
    return;
  }
  courses.forEach((course) => {
    const card = document.createElement("article");
    card.className = "saved-course-item";
    card.innerHTML = `
      <div class="saved-course-details">
        <h3>${course.topic || "Untitled lesson"}</h3>
        <p>${getSubjectLabel(course.subject)} · ${course.level || "Class not set"} · ${course.steps.length} steps</p>
      </div>
      <div class="saved-course-progress"><span style="width: ${Math.min(100, Math.max(0, Math.round((course.activeStep / course.steps.length) * 100)))}%"></span></div>
      <div class="saved-course-actions">
        <button class="saved-course-open" data-course-action="open" data-course-id="${course.courseId}">${state.courseId === course.courseId ? "Continue" : "Open lesson"}</button>
        <button class="saved-course-remove" data-course-action="remove" data-course-id="${course.courseId}">Remove</button>
      </div>
    `;
    list.appendChild(card);
  });
}

function renderDashboardOverview() {
  const courses = getSavedCourses();
  const completedSteps = courses.reduce((total, course) => total + Math.min(Math.max(Number(course.activeStep) || 0, 0), course.steps.length), 0);
  const completedReviews = courses.reduce((total, course) => total + (course.reviewPassed?.length || 0), 0);
  const completedLessons = courses.filter((course) => (Number(course.activeStep) || 0) >= course.steps.length).length;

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
    progressList.innerHTML = `<p class="dashboard-empty-state">Your lesson progress will appear here after you create a lesson.</p>`;
    return;
  }
  courses.slice().sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0)).slice(0, 4).forEach((course) => {
    const stepCount = course.steps.length;
    const completed = Math.min(Math.max(Number(course.activeStep) || 0, 0), stepCount);
    const percent = stepCount ? Math.round((completed / stepCount) * 100) : 0;
    const row = document.createElement("div");
    row.className = "dashboard-progress-row";
    row.innerHTML = `
      <div class="dashboard-progress-details">
        <strong>${course.topic}</strong>
        <span>${getSubjectLabel(course.subject)} · ${course.level} · ${completed}/${stepCount} steps</span>
      </div>
      <div class="dashboard-progress-track"><span style="width: ${percent}%"></span></div>
      <span class="dashboard-progress-value">${percent}%</span>
    `;
    progressList.appendChild(row);
  });
}

// Maths: pull $...$ / $$...$$ / \(...\) out first so the markdown parser cannot mangle it,
// then put it back rendered with KaTeX. Falls back to plain text if KaTeX is not loaded.
const MATH_PATTERN = /\$\$([\s\S]+?)\$\$|\\\(([\s\S]+?)\\\)|\$(?!\s)([^$\n]*?[^\s$])\$(?!\d)/g;

// The AI sometimes writes maths with no dollar signs at all. Find runs of maths-looking words that
// contain at least one LaTeX command, "^", "_" or braces, and treat each whole run as one formula.
const isStrongMath = (t) => /\\[a-zA-Z]+|[\^_{}]/.test(t);
const isWeakMath = (t) => /^[()\[\]|]*(?:[A-Za-z]|-?\d+(?:\.\d+)?|[A-Za-z]?-?\d+[A-Za-z]?)[()\[\]|]*$/.test(t) || /^[=+\-*\/<>()|!&\\\u2264\u2265]+$/.test(t);
const isOperator = (t) => /^[=+\-*\/<>]+$/.test(t);

function wrapBareMath(text, keep) {
  const pieces = String(text).split(/(\s+)/); // words and the whitespace between them
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const words = run.filter((p) => p.word);
    if (words.some((p) => isStrongMath(p.text))) {
      let tex = run.map((p) => p.text).join("");
      const trailing = (tex.match(/[.,;:?!]+$/) || [""])[0];
      if (trailing) tex = tex.slice(0, -trailing.length);
      out.push(keep(tex.trim(), false) + trailing);
    } else {
      out.push(run.map((p) => p.text).join(""));
    }
    run = [];
  };
  let prevWord = "";
  for (const piece of pieces) {
    if (/^\s+$/.test(piece)) {
      if (!run.length) out.push(piece);
      else if (/\n/.test(piece)) { flush(); out.push(piece); }
      else run.push({ word: false, text: piece });
      continue;
    }
    const core = piece.replace(/[.,;:?!]+$/, "");
    const endsSentence = core !== piece;
    const shortWordAfterOperator = /^[a-z]{2,3}$/.test(core) && isOperator(prevWord);
    const mathy = !/[\uE000\uE001]/.test(piece) && (isStrongMath(core) || isWeakMath(core) || shortWordAfterOperator);
    if (mathy) {
      run.push({ word: true, text: piece });
      prevWord = core;
      if (endsSentence) flush();
    } else {
      // Drop trailing whitespace kept inside the run so it is not swallowed by the formula
      let spaces = "";
      while (run.length && !run[run.length - 1].word) spaces = run.pop().text + spaces;
      flush();
      out.push(spaces, piece);
      prevWord = "";
    }
  }
  let spaces = "";
  while (run.length && !run[run.length - 1].word) spaces = run.pop().text + spaces;
  flush();
  out.push(spaces);
  return out.join("");
}

function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderWithMath(markdown, parse) {
  const maths = [];
  const keep = (tex, display) => { maths.push({ tex, display }); return `\uE000${maths.length - 1}\uE001`; };
  const withoutDelimited = String(markdown)
    .replace(MATH_PATTERN, (m, display, paren, inline) => keep(String(display ?? paren ?? inline).trim(), display !== undefined));
  const stripped = wrapBareMath(withoutDelimited, keep);
  return parse(stripped).replace(/\uE000(\d+)\uE001/g, (m, n) => {
    let { tex, display } = maths[Number(n)];
    // Matrix rows end with "\\". JSON often collapses that to one backslash, so put the second one back.
    if (/\\begin\{/.test(tex)) tex = tex.replace(/(?<![\\])\\(?![a-zA-Z\\])/g, "\\\\");
    try {
      if (typeof katex !== "undefined") return katex.renderToString(tex, { throwOnError: false, displayMode: display });
    } catch { /* fall through to plain text */ }
    return escapeHtml(tex);
  });
}

function renderInlineMarkdown(el, markdown) {
  el.innerHTML = renderWithMath(markdown, (text) =>
    (typeof marked !== "undefined" && marked.parseInline) ? marked.parseInline(text) : escapeHtml(text));
}

function renderMarkdown(container, markdown) {
  container.classList.add("markdown-body");
  container.innerHTML = renderWithMath(markdown, (text) =>
    (typeof marked !== "undefined") ? marked.parse(text) : escapeHtml(text));
}

async function requestTutor({ mode, message, history, image = null }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120000);
  let response;
  try {
    response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: state.subject, level: state.level, topic: state.topic, mode, message, history, ...(image ? { image } : {}) }),
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Tutor request timed out after 2 minutes.");
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }

  let result;
  try { result = await response.json(); } catch (e) { throw new Error("Server returned invalid data."); }
  if (!response.ok || result.error) throw new Error(result.error || "Request failed"); 
  return result;
}

function initHome() {
  saveState();
  renderSavedCourses();

  const subjectSelect = $("#subject-select");
  const classSelect = $("#class-level");
  const savedSubject = localStorage.getItem(SUBJECT_PREFERENCE_KEY);
  const preferredSubject = savedSubject || state.subject;
  subjectSelect.value = preferredSubject === "english" ? "english_language" : preferredSubject;
  
  // CHANGED: Fallback is now digital_technology
  if (!subjectSelect.value) subjectSelect.value = "digital_technology";
  
  classSelect.value = state.level || "JSS1";
  const topicInput = $("#topic");
  
  const updateTopicPlaceholder = () => {
    const placeholders = {
      // CHANGED: Replaced computer_studies with digital_technology
      digital_technology: "e.g. Spreadsheet formulas", english_language: "e.g. Prepositions", mathematics: "e.g. Quadratic equations",
      basic_science: "e.g. The digestive system", basic_technology: "e.g. Energy conversion", social_studies: "e.g. National integration",
      civic_education: "e.g. Fundamental human rights", agricultural_science: "e.g. Crop production", business_studies: "e.g. Record keeping",
      biology: "e.g. Cell structure", chemistry: "e.g. Chemical bonding", physics: "e.g. Newton's laws of motion",
      economics: "e.g. Demand and supply", government: "e.g. Arms of government", literature_in_english: "e.g. Poetry analysis", geography: "e.g. Map reading"
    };
    topicInput.placeholder = placeholders[subjectSelect.value] || "e.g. Enter a syllabus topic";
  };
  updateTopicPlaceholder();
  renderDashboardOverview();
  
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
      const course = getSavedCourses().find((c) => c.courseId === courseId);
      if (!course) return;
      state = { ...course, busy: false };
      saveState();
      window.location.assign("/roadmap");
      return;
    }
    
    if (button.dataset.courseAction === "remove") {
      const remainingCourses = getSavedCourses().filter((c) => c.courseId !== courseId);
      localStorage.setItem(COURSES_KEY, JSON.stringify(remainingCourses));
      
      showToast("Lesson removed", "success");
      
      if (state.courseId === courseId) {
        state = { ...state, courseId: null, topic: "", steps: [], activeStep: 0, history: [], hintCount: 1, busy: false, drillQuestionHistory: [] };
        saveState();
        setTimeout(() => window.location.reload(), 1000);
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
    $("#active-course-step").textContent = `Currently on Step ${state.activeStep + 1} of ${state.steps.length}`;
    $("#resume-btn").addEventListener("click", () => window.location.assign("/roadmap"));
  } else {
    $("#active-course-card").hidden = true;
    $("#empty-course-card").hidden = false;
  }

  const lessonBuilderForm = $("#lesson-builder-form");
  
  if (lessonBuilderForm) {
    lessonBuilderForm.addEventListener("submit", async (e) => {
      e.preventDefault(); 
      
      const topic = $("#topic").value.trim(); 
      if (!topic) { 
        setHomeStatus("Enter a topic to create a lesson plan.", "error"); 
        return; 
      }
      
      saveState();
      state = { ...state, courseId: null, subject: subjectSelect.value, level: $("#class-level").value, topic, steps: [], activeStep: 0, history: [], hintCount: 1, reviewPassed: [], drillQuestionHistory: [] };
      saveState();
      setHomeStatus("");
      
      showLoading("Designing your syllabus...");
      
      try {
        const res = await requestTutor({ mode: "roadmap", message: topic, history: [] });
        
        const rawLines = res.reply.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        const extractedSteps = [];
        
        for (const line of rawLines) {
          const match = line.match(/^(?:\d+[.)]|[-*])\s+(.*)$/);
          if (match) extractedSteps.push(match[1]); 
        }

        if (extractedSteps.length >= 3) {
          state.steps = extractedSteps.slice(0, 5);
        } else {
          state.steps = rawLines.slice(0, 5);
        }

        saveState(); 
        window.location.assign("/roadmap");
        
      } catch (e) { 
        hideLoading();
        setHomeStatus(`Failed: ${e.message}`, "error");
      }
    });
  }
}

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
    renderMarkdown(text, step);
    
    const stepStatus = document.createElement("span");
    stepStatus.className = "step-status";
    stepStatus.textContent = isCompleted ? "Complete" : isActive ? "Current" : "Locked";
    li.append(icon, text, stepStatus);
    stepList.append(li);
  });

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
      if (currentQuestionKeys.some((question) => !question || previousQuestionKeys.has(question)) || new Set(currentQuestionKeys).size !== currentQuestionKeys.length) {
        $("#drill-questions").innerHTML = "<p style='color: #EF4444;'>This drill repeated a previous question. Please try again.</p>";
        return;
      }

      state.drillQuestionHistory.push(...questions.map((question) => question.question));
      saveState();

      questions.forEach((q, i) => {
        const qDiv = document.createElement("div");
        const questionText = document.createElement("p");
        questionText.style.cssText = "font-weight: 600; font-size: 16px; margin-bottom: 12px;";
        renderInlineMarkdown(questionText, `${i + 1}. ${q.question}`);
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
          renderInlineMarkdown(optionText, opt);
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
            showToast("Course completed! Excellent work.", "success");
            $("#drill-result").classList.add("drill-result-success");
            $("#drill-result").textContent = `🎉 Congratulations! You passed with ${correct}/${qDivs.length} correct and completed the course!`;
            $("#submit-drill-btn").textContent = "Finish course";
            $("#submit-drill-btn").onclick = () => {
              state.topic = ""; state.steps = []; state.activeStep = 0; state.history = [];
              state.reviewPassed = []; state.drillQuestionHistory = []; state.courseId = null;
              saveState();
              window.location.assign("/");
            };
          }
        } else {
          $("#drill-result").innerHTML = `<span style="color: #EF4444;">You got ${correct}/${qDivs.length}. You must pass to proceed.</span>`;
          $("#submit-drill-btn").textContent = "Review with AI Tutor";
          $("#submit-drill-btn").onclick = () => {
            state.history.push({ role: "user", content: `I just failed the drill for the step: "${state.steps[state.activeStep]}". Can you please explain this specific concept to me again in simpler terms?` });
            saveState();
            window.location.assign("/tutor");
          };
        }
      };
    })
    .catch(err => {
      clearTimeout(timeoutId);
      $("#drill-questions").textContent = err.name === "AbortError" ? "Drill generation timed out. Please try again." : err.message || "Unable to reach the drill service. Check your connection and try again.";
    });
  });

  // Coming straight from a passed review: open the drill automatically
  if (state.autoDrill) {
    state.autoDrill = false;
    saveState();
    sessionStorage.setItem("sg-open-drill", Date.now());
  }
  // Still opens if account sync reloads the page
  if (Date.now() - Number(sessionStorage.getItem("sg-open-drill")) < 60000 && Array.isArray(state.reviewPassed) && state.reviewPassed[state.activeStep]) $("#mark-complete-btn").click();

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
        a.innerHTML = `<strong>${r.title}</strong><span>${r.url}</span><small>${r.reason || ""}</small>`;
        list.appendChild(a);
      });
    } else {
      list.innerHTML = "<p style='font-size:14px; color:var(--muted);'>No specific links found for this topic.</p>";
    }
  } catch (e) { $("#resource-list").innerHTML = "<p style='font-size:14px; color:#EF4444;'>Could not load resources.</p>"; }

  $("#start-tutor").addEventListener("click", () => {
    if (state.history.length === 0) state.pendingQuizStart = true;
    saveState(); window.location.assign("/tutor");
  });
}

function initVoiceInput({ button, input, status, canStart, onLockChange }) {
  let recorder = null; let mediaStream = null; let recordingChunks = []; let recordingTimeout = null;
  const setRecording = (recording) => {
    button.classList.toggle("is-recording", recording);
    const label = recording ? "Stop voice recording" : "Start voice input";
    button.setAttribute("aria-label", label); button.title = label;
  };
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    if (recorder?.state === "recording") { recorder.stop(); return; }
    if (canStart && !canStart()) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { status.textContent = "Voice input is not supported in this browser. You can type instead."; return; }
    button.disabled = true;
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = typeof MediaRecorder.isTypeSupported === "function" ? ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) : "";
      recorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
      recordingChunks = [];
      let recordingFailed = false;
      recorder.ondataavailable = (event) => { if (event.data.size > 0) recordingChunks.push(event.data); };
      recorder.onerror = () => { recordingFailed = true; status.textContent = "Microphone recording failed. Please try again."; if (recorder.state === "recording") recorder.stop(); };
      recorder.onstop = async () => {
        if (recordingTimeout) clearTimeout(recordingTimeout);
        mediaStream?.getTracks().forEach((track) => track.stop());
        mediaStream = null; setRecording(false); button.disabled = true; onLockChange?.(true);
        if (recordingFailed) { button.disabled = false; onLockChange?.(false); return; }
        const audio = new Blob(recordingChunks, { type: recorder.mimeType || "audio/webm" });
        if (!audio.size) { status.textContent = "No audio was recorded. Please try again."; button.disabled = false; onLockChange?.(false); return; }
        status.textContent = "Transcribing your recording...";
        try {
          const response = await fetch("/transcribe", { method: "POST", headers: { "Content-Type": audio.type || "audio/webm" }, body: audio });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error || "Voice transcription failed. Please try again.");
          if (typeof result.transcript !== "string") throw new Error("The transcription service returned an invalid response.");
          if (!result.transcript.trim()) { status.textContent = "No speech was recognized. Please try again or type instead."; return; }
          input.value = [input.value.trim(), result.transcript.trim()].filter(Boolean).join(" ");
          input.dispatchEvent(new Event("input", { bubbles: true })); input.focus();
          status.textContent = "Transcription added. Review it before sending.";
        } catch (error) { status.textContent = error.message || "Voice transcription failed. Please try again."; } 
        finally { button.disabled = false; onLockChange?.(false); }
      };
      recorder.start(); button.disabled = false; setRecording(true); onLockChange?.(true);
      status.textContent = "Recording... Select the microphone again to stop.";
      recordingTimeout = setTimeout(() => { if (recorder?.state === "recording") recorder.stop(); }, 60000);
    } catch (error) {
      mediaStream?.getTracks().forEach((track) => track.stop()); mediaStream = null; button.disabled = false;
      status.textContent = error.name === "NotAllowedError" ? "Allow microphone access in your browser to use voice input." : "Could not start the microphone. Check your browser permissions and try again.";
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
  const speakButton = document.createElement("button"); speakButton.className = "message-speak"; speakButton.type = "button"; speakButton.textContent = "Read aloud"; speakButton.setAttribute("aria-label", "Read tutor response aloud");
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) { speakButton.disabled = true; speakButton.title = "Read aloud is not supported in this browser."; return speakButton; }
  speakButton.addEventListener("click", () => {
    if (activeSpeechButton === speakButton) { window.speechSynthesis.cancel(); activeSpeechButton = null; speakButton.textContent = "Read aloud"; speakButton.setAttribute("aria-label", "Read tutor response aloud"); return; }
    if (activeSpeechButton) { activeSpeechButton.textContent = "Read aloud"; activeSpeechButton.setAttribute("aria-label", "Read tutor response aloud"); }
    window.speechSynthesis.cancel();
    const spoken = bubble.cloneNode(true);
    spoken.querySelectorAll(".katex").forEach((node) => {
      const tex = node.querySelector('annotation[encoding="application/x-tex"]')?.textContent || "";
      node.replaceWith(document.createTextNode(` ${tex.replace(/\\([a-zA-Z]+)/g, "$1 ").replace(/[{}^_]/g, " ")} `));
    });
    const utterance = new SpeechSynthesisUtterance(spoken.textContent.replace(/\s+/g, " ").trim());
    utterance.lang = document.documentElement.lang || "en-US"; utterance.pitch = 1.15; utterance.rate = 0.95;
    const voice = getTutorVoice();
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang; }
    activeSpeechButton = speakButton; speakButton.textContent = "Stop audio"; speakButton.setAttribute("aria-label", "Stop reading aloud");
    const resetButton = () => { if (activeSpeechButton !== speakButton) return; activeSpeechButton = null; speakButton.textContent = "Read aloud"; speakButton.setAttribute("aria-label", "Read tutor response aloud"); };
    utterance.onend = resetButton; utterance.onerror = resetButton; window.speechSynthesis.speak(utterance);
  });
  return speakButton;
}

function addMessage(role, text, sources = []) {
  const chatLog = $("#chat-log"); const row = document.createElement("div"); row.className = `message ${role}`;
  const bubble = document.createElement("div"); bubble.className = "chat-bubble"; renderMarkdown(bubble, text); row.append(bubble);
  if (role === "tutor" || role === "assistant") { row.append(createSpeakButton(bubble)); }
  if (sources && sources.length > 0) {
    const sourceContainer = document.createElement("div"); sourceContainer.className = "message-sources";
    const label = document.createElement("span"); label.className = "message-sources-label"; label.textContent = "Helpful sources"; sourceContainer.appendChild(label);
    sources.forEach(s => { const link = document.createElement("a"); link.href = s.url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = s.title; sourceContainer.appendChild(link); });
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
      const msgToSend = lastMsg.content; state.history.pop(); sendChat(msgToSend, "chat", false); 
    }
  } else {
    const activeStep = state.steps[state.activeStep] || state.topic;
    addMessage("tutor", `Hi! I'm your AI study tutor. We're learning **${state.topic}**, starting with this step: *"${activeStep}"*.\n\nWhat would you like to understand first?`);
  }
  
  answerInput.disabled = false; sendAnswer.disabled = false; if ($("#check-attempt")) $("#check-attempt").disabled = false; 
  if ($("#check-attempt") && Array.isArray(state.reviewPassed) && state.reviewPassed[state.activeStep]) {
    $("#check-attempt").textContent = "Review passed"; $("#check-attempt").disabled = true;
  }
  
  const updateHints = () => {
    chatProgress.innerHTML = ""; chatProgress.setAttribute("aria-valuenow", String(Math.min(4, Math.max(0, state.hintCount))));
    for (let i = 0; i < 4; i++) { const span = document.createElement("span"); span.style.background = i < state.hintCount ? "var(--primary)" : "var(--line)"; chatProgress.append(span); }
    anotherHint.disabled = state.hintCount >= 4 || state.busy;
  };
  updateHints();

  const addVideoResults = (data) => {
    const row = document.createElement("div"); row.className = "message tutor";
    const bubble = document.createElement("div"); bubble.className = "chat-bubble chat-video-bubble";
    const intro = document.createElement("p"); intro.className = "chat-video-intro"; bubble.append(intro);
    const videos = Array.isArray(data.videos) ? data.videos : [];
    if (videos.length) {
      intro.textContent = `Video lessons for ${state.topic} (${getSubjectLabel(state.subject)}, ${state.level || "your class"}):`;
      const frameSlot = document.createElement("div"); frameSlot.className = "chat-video-frame"; frameSlot.hidden = true;
      const list = document.createElement("div"); list.className = "chat-video-list";
      videos.forEach((video) => {
        const card = document.createElement("button"); card.type = "button"; card.className = "video-card chat-video-card";
        const thumb = document.createElement("img"); thumb.src = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`; thumb.alt = ""; thumb.loading = "lazy";
        const copy = document.createElement("span"); copy.className = "video-card-copy";
        const title = document.createElement("strong"); title.textContent = video.title;
        const meta = document.createElement("small"); meta.textContent = "YouTube";
        copy.append(title, meta); card.append(thumb, copy);
        card.addEventListener("click", () => {
          frameSlot.innerHTML = ""; frameSlot.style.backgroundImage = `url("https://i.ytimg.com/vi/${video.id}/hqdefault.jpg")`; frameSlot.style.backgroundSize = "cover"; frameSlot.style.backgroundPosition = "center";
          const frame = document.createElement("iframe"); frame.src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&autoplay=1&playsinline=1`; frame.title = video.title;
          frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"; frame.allowFullscreen = true; frame.loading = "eager"; frame.referrerPolicy = "strict-origin-when-cross-origin";
          frameSlot.append(frame); frameSlot.hidden = false;
          list.querySelectorAll(".video-card").forEach((item) => { item.classList.toggle("active", item === card); });
          frameSlot.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        list.append(card);
      });
      bubble.append(frameSlot, list);
    } else {
      intro.textContent = data.reason === "unavailable" ? "Video search is temporarily unavailable. You can search YouTube directly:" : `I couldn't find video lessons for ${state.topic} right now. Try different words or search YouTube directly:`;
      const link = document.createElement("a"); link.className = "panel-text-link"; link.href = data.searchUrl || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${state.topic} ${state.level || ""} lesson`)}`; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "Search on YouTube ↗"; bubble.append(link);
    }
    row.append(bubble); chatLog.append(row); chatLog.scrollTop = chatLog.scrollHeight;
  };

  findVideos.addEventListener("click", async () => {
    if (state.busy) return; state.busy = true; findVideos.disabled = true; anotherHint.disabled = true; sendAnswer.disabled = true; voiceInput.disabled = true;
    chatStatus.innerHTML = '<span class="typing-indicator"><i></i><i></i><i></i><span>Finding videos</span></span>';
    try {
      const params = new URLSearchParams({ subject: state.subject, level: state.level || "", topic: state.topic });
      const response = await fetch(`/video-search?${params}`); if (!response.ok) throw new Error("Video search failed. Please try again.");
      addVideoResults(await response.json());
    } catch (error) { addMessage("error", `Could not find videos: ${error.message}`); } 
    finally { state.busy = false; findVideos.disabled = false; anotherHint.disabled = state.hintCount >= 4; sendAnswer.disabled = false; voiceInput.disabled = false; chatStatus.textContent = ""; }
  });

  $("#answer-form").addEventListener("submit", (e) => { e.preventDefault(); sendChat(answerInput.value, "chat"); });
  initVoiceInput({ button: voiceInput, input: answerInput, status: chatStatus, canStart: () => !state.busy, onLockChange: (locked) => { sendAnswer.disabled = locked || state.busy; } });
  
  const suggestions = $("#chat-suggestions");
  if (suggestions) {
    suggestions.addEventListener("click", (event) => {
      const button = event.target.closest("[data-prompt]"); if (!button || state.busy) return;
      answerInput.value = button.dataset.prompt; answerInput.focus();
    });
  }
  if ($("#check-attempt")) $("#check-attempt").addEventListener("click", async () => { window.location.assign("/review"); });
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
  state.busy = true; $("#send-answer").disabled = true; $("#voice-input").disabled = true; $("#another-hint").disabled = true; if ($("#find-videos")) $("#find-videos").disabled = true;
  $("#chat-status").innerHTML = '<span class="typing-indicator"><i></i><i></i><i></i><span>Thinking</span></span>'; $("#answer-input").value = "";
  try { 
    const activeStepContext = state.steps[state.activeStep] || state.topic;
    const res = await requestTutor({ mode, message: `[Current Lesson Step: ${activeStepContext}]\n\nStudent says: ${message}`, history: state.history }); 
    if (!res.reply) throw new Error("Empty response");
    addMessage("tutor", res.reply, res.sources); state.history.push({ role: "user", content: message }, { role: "assistant", content: res.reply }); saveState(); return res;
  } catch (e) { addMessage("error", "Error: " + e.message); return false; } 
  finally { 
    state.busy = false; $("#send-answer").disabled = false; $("#voice-input").disabled = false; $("#chat-status").textContent = ""; 
    if ($("#another-hint")) $("#another-hint").disabled = state.hintCount >= 4;
    if ($("#find-videos")) $("#find-videos").disabled = false;
  }
}

// Shrinks a photo in the browser so it uploads fast: longest side 1400px, JPEG.
function prepareImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error("Please choose an image file."));
    if (file.size > 15 * 1024 * 1024) return reject(new Error("That photo is too large. Choose one under 15 MB."));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      resolve({ dataUrl, mimeType: "image/jpeg", data: dataUrl.split(",")[1], name: file.name || "Photo" });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file could not be read as a photo.")); };
    img.src = url;
  });
}

async function initReview() {
  if (!state.topic || !state.steps.length) { window.location.assign("/"); return; }

  const form = $("#review-form"), answer = $("#review-answer"), submit = $("#submit-review"), voice = $("#review-voice"), back = $("#back-to-roadmap"), status = $("#review-status"), log = $("#review-log");
  const step = state.steps[state.activeStep];
  $("#review-course-context").textContent = `${getSubjectLabel(state.subject)} · ${state.level || "Class level not set"} · ${state.topic}`;

  const attachBtn = $("#review-attach"), imageInput = $("#review-image"), preview = $("#review-image-preview"), thumb = $("#review-image-thumb"), imageName = $("#review-image-name"), imageRemove = $("#review-image-remove");
  let pendingImage = null;

  const clearImage = () => { pendingImage = null; imageInput.value = ""; preview.hidden = true; thumb.removeAttribute("src"); };
  attachBtn.addEventListener("click", () => imageInput.click());
  imageRemove.addEventListener("click", clearImage);
  imageInput.addEventListener("change", async () => {
    const file = imageInput.files && imageInput.files[0];
    if (!file) return;
    status.textContent = "Preparing your photo...";
    try {
      pendingImage = await prepareImage(file);
      thumb.src = pendingImage.dataUrl; imageName.textContent = pendingImage.name; preview.hidden = false; status.textContent = "";
    } catch (error) { clearImage(); status.textContent = error.message; }
  });

  const addReviewMessage = (role, text, imageUrl = "") => {
    const row = document.createElement("div"); row.className = `message ${role}`;
    const bubble = document.createElement("div"); bubble.className = "chat-bubble"; renderMarkdown(bubble, text);
    if (imageUrl) { const pic = document.createElement("img"); pic.className = "review-attached-photo"; pic.alt = "Photo of your work"; pic.src = imageUrl; bubble.prepend(pic); }
    row.append(bubble); if (role === "tutor") row.append(createSpeakButton(bubble));
    log.append(row); log.scrollTop = log.scrollHeight; return row;
  };

  const addContinueButton = (row) => {
    const continueButton = document.createElement("button"); continueButton.type = "button"; continueButton.className = "btn btn-primary review-continue"; continueButton.textContent = "Continue to Step Drill";
    continueButton.addEventListener("click", goToDrill); row.append(continueButton);
  };

  const goToDrill = () => { state.autoDrill = true; saveState(); window.location.assign("/roadmap"); };

  const setBusy = (busy) => { submit.disabled = busy; voice.disabled = busy; answer.disabled = busy; attachBtn.disabled = busy; imageRemove.disabled = busy; };

  addReviewMessage("tutor", `**Submit step ${state.activeStep + 1}: ${step}**\n\nExplain the concept in your own words or paste your completed attempt. I'll check it before you move on.`);

  const alreadyPassed = Array.isArray(state.reviewPassed) && state.reviewPassed[state.activeStep];
  if (alreadyPassed) {
    const passedRow = addReviewMessage("tutor", "This step's compulsory review has already passed.");
    addContinueButton(passedRow); setBusy(true);
  }

  const autoGrow = () => { answer.style.height = "auto"; answer.style.height = `${Math.min(answer.scrollHeight, 140)}px`; };
  answer.addEventListener("input", autoGrow);
  answer.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (!submit.disabled) form.requestSubmit(); }
  });

  initVoiceInput({ button: voice, input: answer, status, canStart: () => !submit.disabled, onLockChange: (locked) => { submit.disabled = locked || Boolean(state.reviewPassed?.[state.activeStep]); } });
  back.addEventListener("click", () => window.location.assign("/roadmap"));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const typed = answer.value.trim();
    const photo = pendingImage;
    if (!typed && !photo) { status.textContent = "Please write an explanation, or attach a photo of your work."; answer.focus(); return; }
    const attempt = typed || "(The student attached a photo of their work and wrote no text.)";

    addReviewMessage("user", typed || "*Photo of my work*", photo ? photo.dataUrl : ""); answer.value = ""; autoGrow(); clearImage(); setBusy(true);
    status.textContent = photo ? "The tutor is reading your photo..." : "The tutor is reviewing your work...";

    try {
      const result = await requestTutor({ mode: "review_attempt", message: `[Current Lesson Step: ${step}]\n\nStudent submission: ${attempt}`, history: state.history, image: photo ? { mimeType: photo.mimeType, data: photo.data } : null });
      if (typeof result.passed !== "boolean") throw new Error("The tutor returned an invalid review.");

      if (!Array.isArray(state.reviewPassed)) state.reviewPassed = [];
      state.reviewPassed[state.activeStep] = result.passed;
      state.history.push({ role: "user", content: `Compulsory review submission for "${step}": ${attempt}${photo && typed ? " (with a photo of their work)" : ""}` }, { role: "assistant", content: result.reply });
      saveState();

      if (result.passed) {
        const passedRow = addReviewMessage("tutor", `**Review passed.** ${result.reply}\n\n*Taking you to the drill...*`);
        addContinueButton(passedRow);
        setTimeout(goToDrill, 8000);
      } else {
        addReviewMessage("tutor", `**Not passed yet.** ${result.reply}\n\nCorrect your submission and try again.`);
      }
    } catch (error) { addReviewMessage("error", `Review could not be completed: ${error.message}`); } 
    finally { status.textContent = ""; const passed = Boolean(state.reviewPassed?.[state.activeStep]); setBusy(passed); if (!passed) answer.focus(); }
  });
}

function initVideos() {
  const form = $("#video-search-form"), subjectSelect = $("#video-subject"), levelSelect = $("#video-level"), topicInput = $("#video-topic"), status = $("#video-status"), searchLink = $("#video-search-link"), results = $("#video-results"), playerPanel = $("#video-player-panel"), player = $("#video-player"), playerTitle = $("#video-player-title"), playerLink = $("#video-player-link");

  const savedSubject = localStorage.getItem(SUBJECT_PREFERENCE_KEY);
  if (savedSubject && [...subjectSelect.options].some((option) => option.value === savedSubject)) subjectSelect.value = savedSubject;
  else if (state.subject && [...subjectSelect.options].some((option) => option.value === state.subject)) subjectSelect.value = state.subject;
  
  levelSelect.value = state.level || "JSS1";
  if (state.topic) topicInput.value = state.topic;

  subjectSelect.addEventListener("change", () => { localStorage.setItem(SUBJECT_PREFERENCE_KEY, subjectSelect.value); });

  let playerFrame = null;
  const playVideo = (video) => {
    player.style.backgroundImage = `url("https://i.ytimg.com/vi/${video.id}/hqdefault.jpg")`; player.style.backgroundSize = "cover"; player.style.backgroundPosition = "center";
    if (!playerFrame || !playerFrame.isConnected) {
      playerFrame = document.createElement("iframe"); playerFrame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"; playerFrame.allowFullscreen = true; playerFrame.loading = "eager"; playerFrame.referrerPolicy = "strict-origin-when-cross-origin"; player.append(playerFrame);
    }
    playerFrame.title = video.title; playerFrame.src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&autoplay=1&playsinline=1`;
    playerPanel.hidden = false; playerTitle.textContent = video.title; playerLink.href = video.url;
    results.querySelectorAll(".video-card").forEach((card) => { card.classList.toggle("active", card.dataset.videoId === video.id); });
    playerPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const renderSearchSuggestions = (suggestions) => {
    if (!Array.isArray(suggestions)) return;
    suggestions.forEach((suggestion) => {
      const card = document.createElement("a"); card.className = "video-card video-card-link"; card.href = suggestion.url; card.target = "_blank"; card.rel = "noopener noreferrer";
      const icon = document.createElement("span"); icon.className = "video-search-card-icon"; icon.setAttribute("aria-hidden", "true"); icon.textContent = "▶";
      const copy = document.createElement("span"); copy.className = "video-card-copy"; const title = document.createElement("strong"); title.textContent = suggestion.label; const meta = document.createElement("small"); meta.textContent = "Search on YouTube";
      copy.append(title, meta); card.append(icon, copy); results.append(card);
    });
  };

  const renderVideos = (data) => {
    results.innerHTML = "";
    if (data.searchUrl) { searchLink.href = data.searchUrl; searchLink.hidden = false; }
    if (!Array.isArray(data.videos) || data.videos.length === 0) {
      status.textContent = data.reason === "unavailable" ? "Video search is temporarily unavailable. Use one of these YouTube searches instead:" : `No videos were found for "${data.query}". Try different words, or use one of these YouTube searches:`;
      renderSearchSuggestions(data.suggestions); return;
    }
    status.textContent = `Found ${data.videos.length} video${data.videos.length === 1 ? "" : "s"} for "${data.query}".`;
    const subjectLabel = getSubjectLabel(subjectSelect.value);
    data.videos.forEach((video) => {
      const card = document.createElement("button"); card.type = "button"; card.className = "video-card"; card.dataset.videoId = video.id;
      const thumb = document.createElement("img"); thumb.src = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`; thumb.alt = ""; thumb.loading = "lazy";
      const copy = document.createElement("span"); copy.className = "video-card-copy"; const title = document.createElement("strong"); title.textContent = video.title; const meta = document.createElement("small"); meta.textContent = `${subjectLabel} · ${levelSelect.value}`;
      copy.append(title, meta); card.append(thumb, copy); card.addEventListener("click", () => playVideo(video)); results.append(card);
    });
    playVideo(data.videos[0]);
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault(); const topic = topicInput.value.trim();
    if (!topic) { status.textContent = "Enter a topic to search for videos."; topicInput.focus(); return; }
    localStorage.setItem(SUBJECT_PREFERENCE_KEY, subjectSelect.value);
    const button = $("#video-search-btn"); button.disabled = true; status.textContent = "Searching YouTube for video lessons..."; results.innerHTML = ""; playerPanel.hidden = true; player.innerHTML = ""; searchLink.hidden = true;
    try {
      const params = new URLSearchParams({ subject: subjectSelect.value, level: levelSelect.value, topic });
      const response = await fetch(`/video-search?${params}`); if (!response.ok) throw new Error("Video search failed. Please try again.");
      renderVideos(await response.json());
    } catch (error) { status.textContent = error.message || "Video search failed. Please try again."; } 
    finally { button.disabled = false; }
  });
}

function initExam() {
  const setup = $("#exam-setup"), form = $("#exam-form"), status = $("#exam-status"), startBtn = $("#exam-start-btn");
  const paper = $("#exam-paper"), meta = $("#exam-paper-meta"), qForm = $("#exam-questions-form");
  const result = $("#exam-result"), retryBtn = $("#exam-retry-btn"), submitBtn = $("#exam-submit-btn"), againBtn = $("#exam-again-btn");
  const subjectSelect = $("#exam-subject");
  const EXAM_KEY = "study-guide-exam-prefs";
  let questions = [];
  let submitted = false;
  let currentExam = { board: "WAEC", subject: "" };

  try {
    const prefs = JSON.parse(localStorage.getItem(EXAM_KEY) || "null");
    if (prefs) {
      if (prefs.board) $("#exam-board").value = prefs.board;
      if (prefs.subject && [...subjectSelect.options].some((o) => o.value === prefs.subject)) subjectSelect.value = prefs.subject;
      if (prefs.count) $("#exam-count").value = prefs.count;
    }
  } catch {}

  const badge = $("#exam-badge"), progressText = $("#exam-progress-text"), progressBar = $("#exam-progress-bar"), timerEl = $("#exam-timer"), navEl = $("#exam-nav");
  let timerId = null, startedAt = 0, elapsedMs = 0;
  const fmtTime = (ms) => { const t = Math.floor(ms / 1000); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
  const startTimer = () => { clearInterval(timerId); startedAt = Date.now(); elapsedMs = 0; timerEl.textContent = "00:00"; timerId = setInterval(() => { elapsedMs = Date.now() - startedAt; timerEl.textContent = fmtTime(elapsedMs); }, 1000); };
  const stopTimer = () => { clearInterval(timerId); timerId = null; elapsedMs = Date.now() - startedAt; timerEl.textContent = fmtTime(elapsedMs); };

  const updateProgress = () => {
    const answered = qForm.querySelectorAll(".exam-q input:checked").length;
    progressText.textContent = `${answered} / ${questions.length}`;
    progressBar.style.width = `${questions.length ? (answered / questions.length) * 100 : 0}%`;
    navEl.querySelectorAll(".exam-nav-chip").forEach((chip, i) => {
      chip.classList.toggle("is-answered", Boolean(qForm.querySelector(`input[name="exam-q${i}"]:checked`)));
      chip.classList.remove("is-flagged");
    });
  };


  // Floating result pop-up (congratulation or encouragement)
  let popup = null, popupReturnFocus = null;
  const closePopup = (toResult) => {
    if (!popup) return;
    popup.hidden = true; document.body.classList.remove("exam-popup-open");
    if (toResult) result.scrollIntoView({ behavior: "smooth", block: "center" });
    else if (popupReturnFocus && popupReturnFocus.focus) popupReturnFocus.focus();
  };
  const showResultPopup = ({ percent, score, total, grade, gradeText, feedback }) => {
    const pass = percent >= 50;
    if (!popup) {
      popup = document.createElement("div"); popup.id = "exam-popup"; popup.className = "exam-popup"; popup.hidden = true;
      popup.addEventListener("click", (e) => { if (e.target === popup) closePopup(true); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && popup && !popup.hidden) closePopup(true); });
      document.body.append(popup);
    }
    popupReturnFocus = document.activeElement;
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const heading = pass ? (percent >= 70 ? "Congratulations!" : "Well done, you passed!") : "Don't give up!";
    const text = pass
      ? `You scored ${score} out of ${total}. ${percent >= 70 ? "That is a strong result. Keep this momentum going into the real exam." : "Good work. Read the explanations to push your score even higher."}`
      : `You scored ${score} out of ${total}. This is only practice, and every mistake you learn from now is a mark gained in the real exam. Read the explanations and try again.`;

    const card = document.createElement("div");
    card.className = `exam-popup-card ${pass ? "is-pass" : "is-fail"}`;
    card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true"); card.setAttribute("aria-labelledby", "exam-popup-title");
    const icon = document.createElement("div"); icon.className = "exam-popup-icon"; icon.textContent = pass ? "\u{1F389}" : "\u{1F4AA}";
    const title = document.createElement("h3"); title.id = "exam-popup-title"; title.textContent = heading;
    const big = document.createElement("div"); big.className = "exam-popup-score"; big.textContent = `${percent}%`;
    const gradeEl = document.createElement("div"); gradeEl.className = "exam-popup-grade"; gradeEl.textContent = `Grade ${grade} \u00b7 ${gradeText}`;
    const msg = document.createElement("p"); msg.className = "exam-popup-text"; msg.textContent = text;
    card.append(icon, title, big, gradeEl, msg);
    if (feedback) { const fb = document.createElement("p"); fb.className = "exam-popup-tutor"; fb.textContent = `Tutor: ${feedback}`; card.append(fb); }
    const actions = document.createElement("div"); actions.className = "exam-popup-actions";
    const review = document.createElement("button"); review.type = "button"; review.className = "btn btn-primary"; review.textContent = "Review my answers";
    review.addEventListener("click", () => closePopup(true));
    const again = document.createElement("button"); again.type = "button"; again.className = "btn btn-outline"; again.textContent = "Retake paper";
    again.addEventListener("click", () => { closePopup(false); retryBtn.click(); });
    actions.append(review, again); card.append(actions);
    if (pass && !reduceMotion) {
      const colors = ["#4f46e5", "#10b981", "#f59e0b", "#ec4899", "#06b6d4", "#8b5cf6"];
      const confetti = document.createElement("div"); confetti.className = "exam-confetti"; confetti.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 40; i++) {
        const piece = document.createElement("i");
        piece.style.left = `${Math.random() * 100}%`;
        piece.style.background = colors[i % colors.length];
        piece.style.animationDelay = `${Math.random() * 0.8}s`;
        piece.style.animationDuration = `${2.2 + Math.random() * 1.8}s`;
        piece.style.transform = `rotate(${Math.floor(Math.random() * 360)}deg)`;
        confetti.append(piece);
      }
      popup.replaceChildren(confetti, card);
    } else popup.replaceChildren(card);
    popup.hidden = false; document.body.classList.add("exam-popup-open");
    review.focus();
  };

  const resetAttempt = () => {
    submitted = false; closePopup(false);
    result.hidden = true; result.className = "exam-result"; result.replaceChildren();
    submitBtn.hidden = false; submitBtn.disabled = false; againBtn.hidden = true; retryBtn.hidden = true;
  };

  const renderPaper = () => {
    resetAttempt();
    qForm.replaceChildren(); navEl.replaceChildren();
    questions.forEach((q, i) => {
      const box = document.createElement("div"); box.className = "exam-q"; box.dataset.index = String(i); box.id = `exam-q-${i}`;
      const head = document.createElement("div"); head.className = "exam-q-head";
      const num = document.createElement("span"); num.className = "exam-q-num"; num.textContent = `Question ${i + 1} of ${questions.length}`;
      head.append(num);
      const text = document.createElement("p"); text.className = "exam-q-text"; renderInlineMarkdown(text, q.question);
      box.append(head, text);
      q.options.forEach((opt, j) => {
        const label = document.createElement("label");
        const input = document.createElement("input"); input.type = "radio"; input.name = `exam-q${i}`; input.value = opt;
        const letter = document.createElement("span"); letter.className = "exam-opt-letter"; letter.textContent = "ABCD"[j];
        const span = document.createElement("span"); span.className = "exam-opt-text"; renderInlineMarkdown(span, opt);
        label.append(input, letter, span); box.append(label);
      });
      qForm.append(box);
      const chip = document.createElement("button"); chip.type = "button"; chip.className = "exam-nav-chip"; chip.textContent = String(i + 1);
      chip.setAttribute("aria-label", `Go to question ${i + 1}`);
      chip.addEventListener("click", () => box.scrollIntoView({ behavior: "smooth", block: "center" }));
      navEl.append(chip);
    });
    updateProgress();
  };
  qForm.addEventListener("change", () => { if (!submitted) updateProgress(); });

  const gradeFor = (p) => p >= 75 ? ["A1", "Excellent"] : p >= 70 ? ["B2", "Very good"] : p >= 65 ? ["B3", "Good"] : p >= 60 ? ["C4", "Credit"] : p >= 55 ? ["C5", "Credit"] : p >= 50 ? ["C6", "Credit"] : p >= 45 ? ["D7", "Pass"] : p >= 40 ? ["E8", "Pass"] : ["F9", "Fail"];

  const submitPaper = async () => {
    if (submitted) return;
    const boxes = [...qForm.querySelectorAll(".exam-q")];
    let firstMissing = null;
    boxes.forEach((box) => {
      const answered = box.querySelector("input:checked");
      box.classList.toggle("is-unanswered", !answered);
      navEl.children[Number(box.dataset.index)]?.classList.toggle("is-flagged", !answered);
      if (!answered && !firstMissing) firstMissing = box;
    });
    if (firstMissing) {
      result.hidden = false; result.className = "exam-result"; result.textContent = `Please answer every question before submitting. ${boxes.filter((b) => !b.querySelector("input:checked")).length} left.`;
      firstMissing.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    submitted = true;
    const picks = boxes.map((box) => box.querySelector("input:checked").value);
    submitted = true; stopTimer();
    submitBtn.disabled = true;
    boxes.forEach((box) => box.querySelectorAll("input").forEach((input) => { input.disabled = true; }));
    result.hidden = false; result.className = "exam-result";
    result.textContent = "Your tutor is marking your paper... this can take up to a minute.";

    let marking = null, usedFallback = false;
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 85000);
    try {
      const response = await fetch("/exam-mark", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({
          exam: currentExam.board, subject: currentExam.subject, level: "SSS3",
          answers: questions.map((q, i) => ({ question: q.question, options: q.options, chosen: picks[i], keyAnswer: q.answer, keyExplanation: q.explanation }))
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.results) || data.results.length !== questions.length) throw new Error(data.error || "Marking failed");
      marking = data;
    } catch {
      // Tutor unavailable: fall back to the answer key so the student still gets a score
      usedFallback = true;
      const results = questions.map((q, i) => ({
        correct: picks[i] === q.answer, correctAnswer: q.answer,
        explanation: q.explanation || (picks[i] === q.answer ? "That is the correct answer." : "That is not the correct answer.")
      }));
      const score = results.filter((r) => r.correct).length;
      marking = { results, score, total: results.length, percent: Math.round((score / results.length) * 100), feedback: "" };
    } finally { clearTimeout(timer); }

    boxes.forEach((box, i) => {
      const r = marking.results[i];
      box.classList.add("is-locked");
      const chip = navEl.children[i]; if (chip) { chip.classList.remove("is-answered", "is-flagged"); chip.classList.add(r.correct ? "is-right" : "is-wrong"); }
      const tag = document.createElement("span"); tag.className = `exam-q-tag ${r.correct ? "is-right" : "is-missed"}`; tag.textContent = r.correct ? "Correct" : "Incorrect"; box.querySelector(".exam-q-head").append(tag);
      box.querySelectorAll("label").forEach((label) => {
        const input = label.querySelector("input");
        if (input.value === r.correctAnswer) label.classList.add("is-correct");
        else if (input.checked) label.classList.add("is-wrong");
      });
      const note = document.createElement("p"); note.className = `exam-explain ${r.correct ? "is-right" : "is-missed"}`;
      renderInlineMarkdown(note, `${r.correct ? "**Correct.** " : `**Not quite.** The correct answer is **${r.correctAnswer}**. `}${r.explanation}`);
      box.append(note);
    });

    const { score, total, percent } = marking;
    const [grade, gradeText] = gradeFor(percent);
    const message = percent >= 70 ? "Excellent work. Keep it up." : percent >= 50 ? "Good effort. Read the explanations and try again." : "Keep practising. Read each explanation, then try another set.";
    result.className = `exam-result ${percent >= 50 ? "is-pass" : "is-fail"}`;
    result.replaceChildren();
    const ring = document.createElement("div"); ring.className = "exam-ring"; ring.style.setProperty("--p", String(percent));
    const ringIn = document.createElement("div"); ringIn.className = "exam-ring-inner";
    const big = document.createElement("strong"); big.textContent = `${percent}%`;
    const sm = document.createElement("span"); sm.textContent = "Score";
    ringIn.append(big, sm); ring.append(ringIn);
    const body = document.createElement("div"); body.className = "exam-result-body";
    const title = document.createElement("h3"); title.textContent = `Grade ${grade} · ${gradeText}`;
    const msg = document.createElement("p"); msg.textContent = message;
    const stats = document.createElement("div"); stats.className = "exam-result-stats";
    [["Correct", score], ["Incorrect", total - score], ["Total", total], ["Time", fmtTime(elapsedMs)]].forEach(([k, v]) => {
      const cell = document.createElement("div"); const val = document.createElement("b"); val.textContent = String(v); const lab = document.createElement("span"); lab.textContent = k; cell.append(val, lab); stats.append(cell);
    });
    body.append(title, msg, stats);
    if (marking.feedback) { const fb = document.createElement("p"); fb.className = "exam-score-feedback"; fb.textContent = `Tutor: ${marking.feedback}`; body.append(fb); }
    if (usedFallback) { const fb = document.createElement("p"); fb.className = "exam-score-feedback"; fb.textContent = "Your tutor was unavailable, so this was marked from the answer key."; body.append(fb); }
    result.append(ring, body);
    const note = document.createElement("p"); note.className = "exam-grade-note"; note.textContent = "Grades follow the WAEC scale (A1 to F9) and are for practice only.";
    body.append(note);
    submitBtn.hidden = true; submitBtn.disabled = false; againBtn.hidden = false; retryBtn.hidden = false;
    showResultPopup({ percent, score, total, grade, gradeText, feedback: marking.feedback });
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const board = $("#exam-board").value, subject = subjectSelect.value, count = Number($("#exam-count").value), topic = $("#exam-topic").value.trim();
    try { localStorage.setItem(EXAM_KEY, JSON.stringify({ board, subject, count })); } catch {}
    startBtn.disabled = true; status.className = "status-message"; status.textContent = `Writing your questions... this can take up to ${count === 20 ? 50 : 30} seconds.`;
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch("/exam-questions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exam: board, subject, topic, count, level: "SSS3" }), signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load questions. Please try again.");
      if (!Array.isArray(data) || data.length === 0) throw new Error("No questions were returned. Please try again.");
      questions = data; submitted = false; currentExam = { board, subject };
      renderPaper();
      meta.textContent = `${getSubjectLabel(subject)}${topic ? ` · ${topic}` : ""} · ${questions.length} questions`;
      badge.textContent = board; startTimer();
      setup.hidden = true; paper.hidden = false; status.textContent = "";
      paper.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      status.className = "status-message error";
      status.textContent = error.name === "AbortError" ? "This took too long. Please try again." : (error.message || "Could not load questions. Please try again.");
    } finally { clearTimeout(timer); startBtn.disabled = false; }
  });

  submitBtn.addEventListener("click", submitPaper);
  const leavePaper = () => {
    clearInterval(timerId); resetAttempt(); paper.hidden = true; setup.hidden = false; status.textContent = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  againBtn.addEventListener("click", leavePaper);
  retryBtn.addEventListener("click", () => {
    renderPaper(); startTimer();
    window.scrollTo({ top: paper.offsetTop, behavior: "smooth" });
  });
  $("#exam-back-btn").addEventListener("click", () => {
    if (submitted && submitBtn.disabled) return; // tutor is marking right now
    const answered = qForm.querySelectorAll(".exam-q input:checked").length;
    if (!submitted && answered > 0 && !window.confirm("Leave this paper? Your answers will be lost.")) return;
    leavePaper();
  });
}

function initMobileNav() {
  const sidebar = $(".sidebar"), toggle = $("#mobile-nav-toggle");
  if (!sidebar || !toggle) return;
  const setOpen = (open) => { sidebar.classList.toggle("is-open", open); document.body.classList.toggle("nav-open", open); toggle.setAttribute("aria-expanded", String(open)); toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation"); };
  toggle.addEventListener("click", () => { setOpen(toggle.getAttribute("aria-expanded") !== "true"); });
  sidebar.querySelectorAll(".nav-item").forEach((link) => { link.addEventListener("click", () => setOpen(false)); });
  document.addEventListener("click", (event) => { if (!sidebar.contains(event.target)) setOpen(false); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") { setOpen(false); toggle.focus(); } });
  window.addEventListener("resize", () => { if (window.innerWidth > 900) setOpen(false); });
}

function initTheme() {
  const themeToggle = document.getElementById('theme-toggle');
  if (!themeToggle) return;
  themeToggle.addEventListener('click', () => {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
  });
}

initTheme();
initMobileNav();
if (page === "home") initHome(); 
if (page === "roadmap") initRoadmap(); 
if (page === "tutor") initTutor();
if (page === "review") initReview();
if (page === "videos") initVideos();
if (page === "exam") initExam();
if (page === "tutor") {
  const tutorInput = document.getElementById("answer-input");
  const tutorForm = document.getElementById("answer-form");

  const growTutorInput = () => {
    tutorInput.style.height = "auto";
    tutorInput.style.height = `${Math.min(tutorInput.scrollHeight, 160)}px`;
  };

  // Enter sends, Shift+Enter makes a new line
  tutorInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!state.busy && tutorInput.value.trim()) tutorForm.requestSubmit();
    }
  });

  // Grow while typing
  tutorInput.addEventListener("input", growTutorInput);

  // Shrink after sending
  tutorForm.addEventListener("submit", () => setTimeout(growTutorInput, 0));

  // Grow when a suggestion chip fills the box
  document.getElementById("chat-suggestions")?.addEventListener("click", () => setTimeout(growTutorInput, 0));
}