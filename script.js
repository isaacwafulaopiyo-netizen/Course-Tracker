// ==========================================================================
// Coursework — Academic Dashboard
// Course (programme) is the root; Units are the individual subjects under it.
// ==========================================================================

const STORAGE_KEY = "coursework_state_v2";
const LEGACY_KEY = "coursework_state_v1";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const PALETTE = [
  { color: "#C79A3B", soft: "#F1E4C4" }, // gold
  { color: "#4C7A63", soft: "#DCEAE2" }, // sage
  { color: "#3E6C9E", soft: "#DCE7F3" }, // blue
  { color: "#A94438", soft: "#F3DAD6" }, // brick
  { color: "#7A5C9E", soft: "#E6DEF0" }, // violet
  { color: "#2E8B8B", soft: "#D7EDED" }, // teal
  { color: "#B5652E", soft: "#F2E0CE" }, // amber
];

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);

    // Migrate from the earlier single-tier "courses" model, if present.
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const old = JSON.parse(legacy);
      const migrated = {
        programme: { name: "" },
        units: (old.courses || []).map((c) => ({ ...c, finalGrade: null })),
        classes: (old.classes || []).map((c) => ({ ...c, unitId: c.courseId })),
        assignments: (old.assignments || []).map((a) => ({ ...a, unitId: a.courseId })),
        grades: (old.grades || []).map((g) => ({ ...g, unitId: g.courseId })),
        attendance: (old.attendance || []).map((a) => ({ ...a, unitId: a.courseId })),
      };
      migrated.classes.forEach((c) => delete c.courseId);
      migrated.assignments.forEach((a) => delete a.courseId);
      migrated.grades.forEach((g) => delete g.courseId);
      migrated.attendance.forEach((a) => delete a.courseId);
      return migrated;
    }
  } catch (e) {
    console.warn("Could not read saved data, starting fresh.", e);
  }
  return { programme: { name: "" }, units: [], classes: [], assignments: [], grades: [], attendance: [] };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Could not save data.", e);
  }
  pushState(false);
}

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// ---------- Date / time helpers ----------

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function timeToMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function formatTime(t) {
  const [h, m] = t.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

function formatDateHuman(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function daysUntil(dateStr) {
  const today = new Date(todayStr() + "T00:00:00");
  const target = new Date(dateStr + "T00:00:00");
  return Math.round((target - today) / 86400000);
}

// ---------- Lookups ----------

function getUnit(id) {
  return state.units.find((u) => u.id === id);
}

function unitColor(id) {
  const u = getUnit(id);
  return u ? u.color : PALETTE[0].color;
}

function unitSoft(id) {
  const u = getUnit(id);
  return u ? u.soft : PALETTE[0].soft;
}

function unitName(id) {
  const u = getUnit(id);
  return u ? u.name : "Unassigned";
}

// ---------- Computation ----------

// Continuous-assessment average from logged grade entries (weighted if weights given).
function unitCAAverage(unitId) {
  const grades = state.grades.filter((g) => g.unitId === unitId);
  if (!grades.length) return null;
  let weightedSum = 0;
  let weightTotal = 0;
  grades.forEach((g) => {
    const pct = (g.score / g.max) * 100;
    weightedSum += pct * g.weight;
    weightTotal += g.weight;
  });
  if (weightTotal === 0) {
    return grades.reduce((s, g) => s + (g.score / g.max) * 100, 0) / grades.length;
  }
  return weightedSum / weightTotal;
}

// The figure to show as "the" grade for a unit: final grade once it's out, else CA average.
function unitDisplayGrade(unitId) {
  const u = getUnit(unitId);
  if (u && u.finalGrade !== null && u.finalGrade !== undefined) {
    return { value: u.finalGrade, isFinal: true };
  }
  const ca = unitCAAverage(unitId);
  return ca !== null ? { value: ca, isFinal: false } : null;
}

function overallAverage() {
  const withGrades = state.units.filter((u) => unitDisplayGrade(u.id) !== null);
  if (!withGrades.length) return null;
  const sum = withGrades.reduce((s, u) => s + unitDisplayGrade(u.id).value, 0);
  return sum / withGrades.length;
}

function pendingAssignments() {
  return state.assignments.filter((a) => !a.done);
}

// ==========================================================================
// Rendering
// ==========================================================================

function renderAll() {
  renderProgramme();
  renderOverview();
  renderTimetable();
  renderUnits();
  renderAssignments();
  renderAttendance();
}

function renderProgramme() {
  const name = state.programme && state.programme.name;
  document.getElementById("programmeName").textContent = name || "Set your course";
  document.getElementById("unitsEyebrow").textContent = name ? `Units on ${name}` : "Units on your course";
}

// ---------- Overview ----------

function renderOverview() {
  document.getElementById("todayDate").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const avg = overallAverage();
  const attendanceRecords = state.attendance.filter((a) => a.status !== "excused");
  const presentCount = state.attendance.filter((a) => a.status === "present").length;
  const overallAttendance = attendanceRecords.length
    ? Math.round((presentCount / attendanceRecords.length) * 100)
    : null;

  const stats = [
    { num: state.units.length, label: "Units this term" },
    { num: pendingAssignments().length, label: "Pending tasks" },
    { num: avg !== null ? `${avg.toFixed(0)}%` : "—", label: "Overall average" },
    { num: overallAttendance !== null ? `${overallAttendance}%` : "—", label: "Attendance rate" },
  ];

  document.getElementById("statRow").innerHTML = stats
    .map(
      (s) => `
      <div class="stat-card">
        <span class="stat-num">${s.num}</span>
        <span class="stat-label">${s.label}</span>
      </div>`
    )
    .join("");

  // Today's lessons (multiple per day supported — all of today's are listed, sorted by time)
  const jsDay = new Date().getDay();
  const todayIdx = jsDay === 0 ? -1 : jsDay - 1; // -1 = Sunday, no lessons shown
  const todaysClasses = state.classes
    .filter((c) => c.day === todayIdx)
    .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));

  const todayEl = document.getElementById("todayClasses");
  if (!todaysClasses.length) {
    todayEl.innerHTML = `<p class="empty-note">No lessons scheduled today. Enjoy the breathing room.</p>`;
  } else {
    todayEl.innerHTML = todaysClasses
      .map(
        (c) => `
        <div class="today-item" style="--course-color:${unitColor(c.unitId)}">
          <span class="t-time">${formatTime(c.start)}</span>
          <div class="t-main">
            <div class="t-title">${unitName(c.unitId)}</div>
            <div class="t-sub">${c.location || "No location set"}</div>
          </div>
        </div>`
      )
      .join("");
  }

  // Due soon
  const dueSoon = pendingAssignments()
    .sort((a, b) => new Date(a.due) - new Date(b.due))
    .slice(0, 5);

  const dueEl = document.getElementById("dueSoonList");
  if (!dueSoon.length) {
    dueEl.innerHTML = `<p class="empty-note">Nothing pending. You're all caught up.</p>`;
  } else {
    dueEl.innerHTML = dueSoon
      .map((a) => {
        const d = daysUntil(a.due);
        const label = d < 0 ? `${Math.abs(d)}d overdue` : d === 0 ? "Today" : `in ${d}d`;
        return `
        <div class="due-item" style="--course-color:${unitColor(a.unitId)}">
          <span class="t-time">${label}</span>
          <div class="t-main">
            <div class="t-title">${a.title}</div>
            <div class="t-sub">${unitName(a.unitId)}</div>
          </div>
        </div>`;
      })
      .join("");
  }

  // Unit standing
  const standingEl = document.getElementById("standingList");
  if (!state.units.length) {
    standingEl.innerHTML = `<p class="empty-note">Add a unit to start tracking your standing.</p>`;
  } else {
    standingEl.innerHTML = state.units
      .map((u) => {
        const grade = unitDisplayGrade(u.id);
        const pct = grade ? grade.value : 0;
        return `
        <div class="standing-card" style="--course-color:${u.color}">
          <div class="s-name">${u.name}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.min(pct, 100)}%"></div></div>
          <div class="s-pct">${grade ? grade.value.toFixed(1) + "%" + (grade.isFinal ? " · final" : " · CA avg") : "No grades yet"}</div>
        </div>`;
      })
      .join("");
  }
}

// ---------- Timetable ----------

function renderTimetable() {
  const grid = document.getElementById("plannerGrid");
  grid.innerHTML = DAYS.map((day, idx) => {
    const dayClasses = state.classes
      .filter((c) => c.day === idx)
      .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));

    const body = dayClasses.length
      ? dayClasses
          .map(
            (c) => `
        <div class="pg-class" style="--course-color:${unitColor(c.unitId)};--course-soft:${unitSoft(
              c.unitId
            )}" data-class-id="${c.id}">
          <span class="pc-time">${formatTime(c.start)}–${formatTime(c.end)}</span>
          <span class="pc-title">${unitName(c.unitId)}</span>
          ${c.location ? `<span class="pc-loc">${c.location}</span>` : ""}
        </div>`
          )
          .join("")
      : `<div class="pg-empty">No lessons</div>`;

    return `
      <div class="pg-col">
        <div class="pg-head">${day}</div>
        <div class="pg-body">${body}</div>
      </div>`;
  }).join("");

  grid.querySelectorAll(".pg-class").forEach((el) => {
    el.addEventListener("click", () => {
      const cls = state.classes.find((c) => c.id === el.dataset.classId);
      if (cls && confirm(`Remove ${unitName(cls.unitId)} on ${DAYS[cls.day]}?`)) {
        state.classes = state.classes.filter((c) => c.id !== cls.id);
        saveState();
        renderTimetable();
        renderOverview();
        showToast("Lesson removed");
      }
    });
  });
}

// ---------- Units & Grades ----------

function renderUnits() {
  const el = document.getElementById("unitsList");
  if (!state.units.length) {
    el.innerHTML = `<p class="empty-note">No units yet — add your first unit to begin tracking grades.</p>`;
    return;
  }

  el.innerHTML = state.units
    .map((u) => {
      const ca = unitCAAverage(u.id);
      const grades = state.grades.filter((g) => g.unitId === u.id);
      const rows = grades
        .map(
          (g) => `
        <tr>
          <td>${g.name}</td>
          <td>${g.score}/${g.max}</td>
          <td>${g.weight}%</td>
          <td>${((g.score / g.max) * 100).toFixed(1)}%</td>
          <td><span class="g-del" data-del-grade="${g.id}" title="Delete">&times;</span></td>
        </tr>`
        )
        .join("");

      const headValue =
        u.finalGrade !== null && u.finalGrade !== undefined
          ? `${u.finalGrade.toFixed(1)}%`
          : ca !== null
          ? `${ca.toFixed(1)}%`
          : "—";

      const finalRow =
        u.finalGrade !== null && u.finalGrade !== undefined
          ? `<div class="final-grade-row">
               <span>End-of-year grade: <strong>${u.finalGrade.toFixed(1)}%</strong></span>
               <button class="btn-ghost" data-edit-final="${u.id}">Edit</button>
               <button class="btn-ghost danger" data-clear-final="${u.id}">Clear</button>
             </div>`
          : `<div class="final-grade-row">
               <span class="empty-note" style="padding:0;">No end-of-year grade recorded yet</span>
               <button class="btn-ghost" data-edit-final="${u.id}">+ Set final grade</button>
             </div>`;

      return `
      <div class="course-card" data-unit-id="${u.id}">
        <div class="course-card-head" data-toggle="${u.id}" style="--course-color:${u.color}">
          <span class="course-tag">${u.code || "—"}</span>
          <span class="c-name">${u.name}</span>
          <span class="c-credits">${u.credits ? u.credits + " units" : ""}</span>
          <span class="c-avg">${headValue}</span>
        </div>
        <div class="course-body">
          ${finalRow}
          <h3 class="ca-heading">Continuous assessment</h3>
          <table class="grades-table">
            <thead><tr><th>Assessment</th><th>Score</th><th>Weight</th><th>%</th><th></th></tr></thead>
            <tbody>${rows || `<tr><td colspan="5" class="empty-note">No CA grades recorded yet</td></tr>`}</tbody>
          </table>
          <div class="row-actions">
            <button class="btn-ghost" data-add-grade="${u.id}">+ Add CA grade</button>
            <button class="btn-ghost danger" data-del-unit="${u.id}">Delete unit</button>
          </div>
        </div>
      </div>`;
    })
    .join("");

  el.querySelectorAll("[data-toggle]").forEach((head) => {
    head.addEventListener("click", (e) => {
      if (e.target.closest("[data-add-grade], [data-del-unit]")) return;
      head.closest(".course-card").classList.toggle("open");
    });
  });

  el.querySelectorAll("[data-add-grade]").forEach((btn) => {
    btn.addEventListener("click", () => openAddGradeModal(btn.dataset.addGrade));
  });

  el.querySelectorAll("[data-edit-final]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openFinalGradeModal(btn.dataset.editFinal);
    });
  });

  el.querySelectorAll("[data-clear-final]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const u = getUnit(btn.dataset.clearFinal);
      u.finalGrade = null;
      saveState();
      renderUnits();
      renderOverview();
    });
  });

  el.querySelectorAll("[data-del-unit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.delUnit;
      if (confirm(`Delete ${unitName(id)} and all its grades, lessons, and assignments?`)) {
        state.units = state.units.filter((u) => u.id !== id);
        state.classes = state.classes.filter((c) => c.unitId !== id);
        state.assignments = state.assignments.filter((a) => a.unitId !== id);
        state.grades = state.grades.filter((g) => g.unitId !== id);
        state.attendance = state.attendance.filter((a) => a.unitId !== id);
        saveState();
        renderAll();
        showToast("Unit deleted");
      }
    });
  });

  el.querySelectorAll("[data-del-grade]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      state.grades = state.grades.filter((g) => g.id !== btn.dataset.delGrade);
      saveState();
      renderUnits();
      renderOverview();
    });
  });
}

// ---------- Assignments ----------

let assignmentFilter = "pending";

function renderAssignments() {
  const el = document.getElementById("assignmentsList");
  let list = state.assignments.slice();

  if (assignmentFilter === "pending") list = list.filter((a) => !a.done);
  else if (assignmentFilter === "done") list = list.filter((a) => a.done);

  list.sort((a, b) => new Date(a.due) - new Date(b.due));

  if (!list.length) {
    el.innerHTML = `<p class="empty-note">Nothing here.</p>`;
    return;
  }

  el.innerHTML = list
    .map((a) => {
      const d = daysUntil(a.due);
      const overdue = !a.done && d < 0;
      const dueLabel = a.done
        ? formatDateHuman(a.due)
        : d < 0
        ? `${Math.abs(d)}d overdue`
        : d === 0
        ? "Due today"
        : d === 1
        ? "Due tomorrow"
        : formatDateHuman(a.due);

      return `
      <div class="assignment-card ${a.done ? "done" : ""} ${overdue ? "overdue" : ""}" style="--course-color:${unitColor(
        a.unitId
      )}">
        <div class="a-check" data-toggle-done="${a.id}">${a.done ? "✓" : ""}</div>
        <div class="a-main">
          <div class="a-title">${a.title}</div>
          <div class="a-sub">${unitName(a.unitId)}${a.weight ? " · " + a.weight + "%" : ""}</div>
        </div>
        <div class="a-due">${dueLabel}</div>
        <span class="a-del" data-del-assignment="${a.id}">&times;</span>
      </div>`;
    })
    .join("");

  el.querySelectorAll("[data-toggle-done]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const a = state.assignments.find((x) => x.id === btn.dataset.toggleDone);
      a.done = !a.done;
      saveState();
      renderAssignments();
      renderOverview();
    });
  });

  el.querySelectorAll("[data-del-assignment]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.assignments = state.assignments.filter((a) => a.id !== btn.dataset.delAssignment);
      saveState();
      renderAssignments();
      renderOverview();
      showToast("Assignment removed");
    });
  });
}

// ---------- Attendance ----------

function renderAttendance() {
  const el = document.getElementById("attendanceList");
  if (!state.units.length) {
    el.innerHTML = `<p class="empty-note">Add a unit first to start tracking attendance.</p>`;
    return;
  }

  el.innerHTML = state.units
    .map((u) => {
      const records = state.attendance.filter((a) => a.unitId === u.id);
      const counted = records.filter((a) => a.status !== "excused");
      const present = counted.filter((a) => a.status === "present").length;
      const pct = counted.length ? (present / counted.length) * 100 : null;
      const pctClass = pct === null ? "" : pct < 75 ? "low" : "ok";

      return `
      <div class="attendance-card" style="--course-color:${u.color}">
        <div class="att-top">
          <span class="att-name">${u.name}</span>
          <span class="att-pct ${pctClass}">${pct !== null ? pct.toFixed(0) + "%" : "—"}</span>
        </div>
        <div class="att-meta">${records.length} session${records.length === 1 ? "" : "s"} logged
          ${pct !== null && pct < 75 ? " · below typical 75% requirement" : ""}
        </div>
        <div class="att-actions">
          <button class="att-btn present" data-mark="${u.id}" data-status="present">Present</button>
          <button class="att-btn absent" data-mark="${u.id}" data-status="absent">Absent</button>
          <button class="att-btn excused" data-mark="${u.id}" data-status="excused">Excused</button>
        </div>
      </div>`;
    })
    .join("");

  el.querySelectorAll("[data-mark]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.attendance.push({
        id: uid(),
        unitId: btn.dataset.mark,
        date: todayStr(),
        status: btn.dataset.status,
      });
      saveState();
      renderAttendance();
      renderOverview();
      showToast(`Marked ${btn.dataset.status} for today`);
    });
  });
}

// ==========================================================================
// Tabs / navigation
// ==========================================================================

function switchView(view) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === view));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
}

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => switchView(tab.dataset.view));
});

document.querySelectorAll("[data-view-link]").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.viewLink));
});

// ==========================================================================
// Modal system
// ==========================================================================

const modalBackdrop = document.getElementById("modalBackdrop");
const modalTitle = document.getElementById("modalTitle");
const modalForm = document.getElementById("modalForm");

function openModal(title, html, onSubmit, submitLabel) {
  modalTitle.textContent = title;
  modalForm.innerHTML = html + `<button type="submit" class="modal-submit">${submitLabel || "Save"}</button>`;
  modalBackdrop.classList.add("open");
  modalForm.onsubmit = (e) => {
    e.preventDefault();
    onSubmit(new FormData(modalForm));
  };

  modalForm.querySelectorAll(".swatch").forEach((sw) => {
    sw.addEventListener("click", () => {
      modalForm.querySelectorAll(".swatch").forEach((s) => s.classList.remove("selected"));
      sw.classList.add("selected");
      modalForm.querySelector('input[name="color"]').value = sw.dataset.color;
      modalForm.querySelector('input[name="soft"]').value = sw.dataset.soft;
    });
  });
}

function closeModal() {
  modalBackdrop.classList.remove("open");
  modalForm.onsubmit = null;
}

document.getElementById("modalClose").addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeModal();
});

function unitOptions(selectedId) {
  if (!state.units.length) return `<option value="">No units yet — add one first</option>`;
  return state.units
    .map((u) => `<option value="${u.id}" ${u.id === selectedId ? "selected" : ""}>${u.name}</option>`)
    .join("");
}

function swatchesHTML() {
  return `
    <div class="field">
      <label>Color</label>
      <div class="swatches">
        ${PALETTE.map(
          (p, i) =>
            `<span class="swatch ${i === 0 ? "selected" : ""}" style="background:${p.color}" data-color="${p.color}" data-soft="${p.soft}"></span>`
        ).join("")}
      </div>
      <input type="hidden" name="color" value="${PALETTE[0].color}">
      <input type="hidden" name="soft" value="${PALETTE[0].soft}">
    </div>`;
}

// ---------- Edit programme (the root "Course") ----------

document.getElementById("programmeBtn").addEventListener("click", () => {
  openModal(
    "Your course",
    `
    <div class="field">
      <label>Course / programme name</label>
      <input type="text" name="name" placeholder="e.g. BSc Computer Science" value="${(state.programme && state.programme.name) || ""}" required>
    </div>
    `,
    (fd) => {
      state.programme = { name: fd.get("name").trim() };
      saveState();
      renderProgramme();
      closeModal();
      showToast("Course updated");
    }
  );
});

// ---------- Add Unit ----------

document.getElementById("addUnitBtn").addEventListener("click", () => {
  openModal(
    "Add unit",
    `
    <div class="field">
      <label>Unit name</label>
      <input type="text" name="name" placeholder="e.g. Data Structures" required>
    </div>
    <div class="field-row">
      <div class="field">
        <label>Code</label>
        <input type="text" name="code" placeholder="e.g. CS201">
      </div>
      <div class="field">
        <label>Credit units</label>
        <input type="number" name="credits" min="0" step="0.5" placeholder="3">
      </div>
    </div>
    ${swatchesHTML()}
    `,
    (fd) => {
      const name = fd.get("name").trim();
      if (!name) return;
      state.units.push({
        id: uid(),
        name,
        code: fd.get("code").trim(),
        credits: fd.get("credits") ? Number(fd.get("credits")) : null,
        color: fd.get("color"),
        soft: fd.get("soft"),
        finalGrade: null,
      });
      saveState();
      renderAll();
      closeModal();
      showToast("Unit added");
    }
  );
});

// ---------- Add Lesson (class) ----------

document.getElementById("addClassBtn").addEventListener("click", () => {
  if (!state.units.length) {
    showToast("Add a unit first");
    return;
  }
  openModal(
    "Add lesson",
    `
    <div class="field">
      <label>Unit</label>
      <select name="unitId" required>${unitOptions()}</select>
    </div>
    <div class="field">
      <label>Day</label>
      <select name="day" required>
        ${DAYS.map((d, i) => `<option value="${i}">${d}</option>`).join("")}
      </select>
    </div>
    <div class="field-row">
      <div class="field">
        <label>Start time</label>
        <input type="time" name="start" required>
      </div>
      <div class="field">
        <label>End time</label>
        <input type="time" name="end" required>
      </div>
    </div>
    <div class="field">
      <label>Location (optional)</label>
      <input type="text" name="location" placeholder="e.g. Room 204">
    </div>
    <p class="empty-note" style="padding:0;">You can add more than one lesson per day — just repeat this for each one.</p>
    `,
    (fd) => {
      const start = fd.get("start");
      const end = fd.get("end");
      if (timeToMinutes(end) <= timeToMinutes(start)) {
        showToast("End time must be after start time");
        return;
      }
      state.classes.push({
        id: uid(),
        unitId: fd.get("unitId"),
        day: Number(fd.get("day")),
        start,
        end,
        location: fd.get("location").trim(),
      });
      saveState();
      renderTimetable();
      renderOverview();
      closeModal();
      showToast("Lesson added");
    }
  );
});

// ---------- Add Assignment ----------

document.getElementById("addAssignmentBtn").addEventListener("click", () => {
  if (!state.units.length) {
    showToast("Add a unit first");
    return;
  }
  openModal(
    "Add assignment",
    `
    <div class="field">
      <label>Title</label>
      <input type="text" name="title" placeholder="e.g. Problem set 3" required>
    </div>
    <div class="field">
      <label>Unit</label>
      <select name="unitId" required>${unitOptions()}</select>
    </div>
    <div class="field-row">
      <div class="field">
        <label>Due date</label>
        <input type="date" name="due" required>
      </div>
      <div class="field">
        <label>Weight % (optional)</label>
        <input type="number" name="weight" min="0" max="100" placeholder="10">
      </div>
    </div>
    `,
    (fd) => {
      const title = fd.get("title").trim();
      if (!title) return;
      state.assignments.push({
        id: uid(),
        title,
        unitId: fd.get("unitId"),
        due: fd.get("due"),
        weight: fd.get("weight") ? Number(fd.get("weight")) : null,
        done: false,
      });
      saveState();
      renderAssignments();
      renderOverview();
      closeModal();
      showToast("Assignment added");
    }
  );
});

// ---------- Add CA Grade ----------

function openAddGradeModal(unitId) {
  openModal(
    `Add CA grade — ${unitName(unitId)}`,
    `
    <div class="field">
      <label>Assessment name</label>
      <input type="text" name="name" placeholder="e.g. CAT 1, Assignment 2" required>
    </div>
    <div class="field-row">
      <div class="field">
        <label>Score</label>
        <input type="number" name="score" step="0.1" required>
      </div>
      <div class="field">
        <label>Out of</label>
        <input type="number" name="max" step="0.1" required>
      </div>
    </div>
    <div class="field">
      <label>Weight % (toward unit's CA grade)</label>
      <input type="number" name="weight" min="0" max="100" placeholder="20" required>
    </div>
    `,
    (fd) => {
      const score = Number(fd.get("score"));
      const max = Number(fd.get("max"));
      if (!max || max <= 0) {
        showToast("'Out of' must be greater than 0");
        return;
      }
      state.grades.push({
        id: uid(),
        unitId,
        name: fd.get("name").trim(),
        score,
        max,
        weight: Number(fd.get("weight")),
      });
      saveState();
      renderUnits();
      renderOverview();
      closeModal();
      showToast("Grade added");
    }
  );
}

// ---------- Set / edit end-of-year final grade ----------

function openFinalGradeModal(unitId) {
  const u = getUnit(unitId);
  openModal(
    `End-of-year grade — ${unitName(unitId)}`,
    `
    <div class="field">
      <label>Final grade (%)</label>
      <input type="number" name="finalGrade" min="0" max="100" step="0.1" value="${
        u.finalGrade !== null && u.finalGrade !== undefined ? u.finalGrade : ""
      }" required>
    </div>
    <p class="empty-note" style="padding:0;">This overrides the CA average as the unit's headline grade once set.</p>
    `,
    (fd) => {
      u.finalGrade = Number(fd.get("finalGrade"));
      saveState();
      renderUnits();
      renderOverview();
      closeModal();
      showToast("Final grade saved");
    },
    "Save grade"
  );
}

// ---------- Assignment filters ----------

document.getElementById("assignmentFilters").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#assignmentFilters .chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  assignmentFilter = chip.dataset.filter;
  renderAssignments();
});

// ==========================================================================
// Toast
// ==========================================================================

let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}

// ==========================================================================
// Term label + init
// ==========================================================================

function setTermLabel() {
  const d = new Date();
  const month = d.getMonth();
  const year = d.getFullYear();
  let term;
  if (month >= 7 || month === 0) term = `Fall ${month === 0 ? year - 1 : year}`;
  else if (month >= 4) term = `Summer ${year}`;
  else term = `Spring ${year}`;
  document.getElementById("termLabel").textContent = term;
}


setTermLabel();
initSupabase();
renderAll();

// ==========================================================================
// Cloud sync (optional) — Supabase
//
// Two devices that enter the SAME sync code point at the same database
// row. Whichever device saves last wins for anything they both touch,
// but since it's just one person on two devices that's rarely an issue.
// ==========================================================================

const SYNC_CODE_KEY = "coursework_sync_code";
let syncCode = localStorage.getItem(SYNC_CODE_KEY) || null;
let sb = null;
let syncEnabled = false;
let syncChannel = null;
let lastPushedPayload = null;
let pushTimer = null;

function initSupabase() {
  if (typeof SUPABASE_URL === "undefined" || !SUPABASE_URL || !SUPABASE_KEY) {
    setSyncStatus("unavailable", "Sync not set up");
    return;
  }
  try {
    sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    syncEnabled = true;
    if (syncCode) {
      connectSync(syncCode, false);
    } else {
      setSyncStatus("off", "Set up sync");
    }
  } catch (e) {
    console.warn("Supabase init failed", e);
    setSyncStatus("unavailable", "Sync unavailable");
  }
}

function setSyncStatus(mode, text) {
  const dot = document.getElementById("syncDot");
  const label = document.getElementById("syncStatusText");
  if (!dot || !label) return;
  dot.className = "sync-dot " + mode;
  label.textContent = text;
}

function applyRemoteRow(row) {
  if (!row || !row.payload) return;
  if (row.payload === lastPushedPayload) return; // echo of our own write, or nothing new
  try {
    state = JSON.parse(row.payload);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    renderAll();
  } catch (e) {
    console.warn("Bad remote payload", e);
  }
}

function connectSync(code, isNew) {
  syncCode = code.trim().toUpperCase();
  localStorage.setItem(SYNC_CODE_KEY, syncCode);
  setSyncStatus("connecting", "Connecting…");

  if (syncChannel) sb.removeChannel(syncChannel);

  if (isNew) {
    pushState(true);
  } else {
    sb
      .from("coursework")
      .select("*")
      .eq("code", syncCode)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          console.warn("Initial pull failed", error);
          setSyncStatus("error", "Sync error");
          return;
        }
        if (data) applyRemoteRow(data);
        setSyncStatus("on", `Synced · ${syncCode}`);
      });
  }

  syncChannel = sb
    .channel(`coursework-${syncCode}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "coursework", filter: `code=eq.${syncCode}` },
      (payload) => applyRemoteRow(payload.new)
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") setSyncStatus("on", `Synced · ${syncCode}`);
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setSyncStatus("error", "Sync error");
    });
}

function pushState(immediate) {
  if (!syncEnabled || !syncCode || !sb) return;
  clearTimeout(pushTimer);
  const doPush = () => {
    const payload = JSON.stringify(state);
    lastPushedPayload = payload;
    sb
      .from("coursework")
      .upsert({ code: syncCode, payload: payload, updated_at: new Date().toISOString() })
      .then(({ error }) => {
        if (error) console.warn("Push failed", error);
      });
  };
  if (immediate) doPush();
  else pushTimer = setTimeout(doPush, 700);
}

function disconnectSync() {
  if (syncChannel) sb.removeChannel(syncChannel);
  syncChannel = null;
  syncCode = null;
  localStorage.removeItem(SYNC_CODE_KEY);
  setSyncStatus("off", "Set up sync");
}

function generateSyncCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

document.getElementById("syncStatusBtn").addEventListener("click", () => {
  if (!syncEnabled) {
    openModal(
      "Sync isn't set up yet",
      `<p class="empty-note" style="padding:0;">Cloud sync needs a one-time, free Supabase setup. See SYNC_SETUP.md in your downloaded files for the steps, then add your project's URL and key to supabase-config.js.</p>`,
      () => closeModal(),
      "Got it"
    );
    return;
  }

  if (syncCode) {
    openModal(
      "Sync settings",
      `
      <div class="field">
        <label>Your sync code</label>
        <input type="text" value="${syncCode}" readonly
          style="font-family:var(--font-mono); font-weight:700; letter-spacing:0.12em; text-align:center; font-size:1.15rem;">
      </div>
      <p class="empty-note" style="padding:0;">Enter this exact code on your other device (tap "Set up sync" there, then Join an existing code) to link it to this data.</p>
      <button type="button" class="btn-ghost danger" id="stopSyncBtn" style="width:100%; margin-top:0.3rem;">Stop syncing this device</button>
      `,
      () => closeModal(),
      "Done"
    );
    document.getElementById("stopSyncBtn").addEventListener("click", () => {
      disconnectSync();
      closeModal();
      showToast("Sync stopped on this device");
    });
  } else {
    const suggested = generateSyncCode();
    openModal(
      "Set up sync",
      `
      <div class="field">
        <label>New sync code for this data</label>
        <input type="text" name="newCode" value="${suggested}"
          style="font-family:var(--font-mono); font-weight:700; letter-spacing:0.12em; text-align:center; font-size:1.15rem; text-transform:uppercase;">
      </div>
      <button type="button" class="btn-primary" id="createSyncBtn" style="width:100%;">Use this code &amp; start syncing</button>
      <div style="text-align:center; margin:0.5rem 0; color:var(--ink-soft); font-size:0.8rem;">— or, on a second device —</div>
      <div class="field">
        <label>Join a code from your other device</label>
        <input type="text" name="joinCode" placeholder="e.g. 7K9QXZ" style="text-transform:uppercase;">
      </div>
      `,
      (fd) => {
        const join = fd.get("joinCode").trim();
        if (join) {
          connectSync(join, false);
          closeModal();
          showToast("Joined sync — pulling data…");
        }
      },
      "Join code"
    );
    document.getElementById("createSyncBtn").addEventListener("click", () => {
      const code = modalForm.querySelector('input[name="newCode"]').value.trim();
      if (!code) return;
      connectSync(code, true);
      closeModal();
      showToast("Sync started — enter this code on your other device");
    });
  }
});