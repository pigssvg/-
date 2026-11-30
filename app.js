"use strict";

const questions = [
  ["minutes", "요리에 얼마나 시간을 사용할 수 있나요?", ["10분 이내", "20분 이내", "30분 이내", "60분 이내"]],
  ["cuisine", "어떤 종류의 음식을 원하나요?", ["한식", "양식", "중식", "일식"]],
  ["spice", "매운 음식은 얼마나 좋아하나요?", ["맵지 않게", "보통", "맵게"]],
  ["difficulty", "어느 정도 난이도의 요리를 원하나요?", ["쉬움", "보통", "어려움"]]
];
const screen = document.querySelector("#screen");
const state = { names: [], preferences: {}, page: 1, edit: -1, servings: 1, recipe: null, results: [] };
const normalize = name => name.trim().toLowerCase();
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 6, useGrouping: false });
const noPreference = "상관없음";
const timer = { remaining: 300, endsAt: 0, finished: false };

function recommend(names, preferences, catalog = recipes) {
  const pantry = new Set(names.map(normalize));
  return catalog.filter(recipe => questions.every(([key]) => {
    const choice = preferences[key];
    if (choice === noPreference) return true;
    return key === "minutes" ? recipe.minutes <= parseInt(choice, 10) : recipe[key] === choice;
  })).map(recipe => {
    const owned = recipe.ingredients.filter(([name]) => pantry.has(normalize(name)));
    const missing = recipe.ingredients.filter(([name]) => !pantry.has(normalize(name)));
    return { recipe, owned, missing };
  }).filter(result => result.owned.length > 0).sort((a, b) =>
    a.missing.length - b.missing.length || b.owned.length - a.owned.length || a.recipe.minutes - b.recipe.minutes
  );
}

function validateName(value, names, edit) {
  if (!value) return "식재료명을 입력해주세요.";
  if ([...value].length > 30) return "식재료명은 30자 이내로 입력해주세요.";
  if (names.some((name, index) => edit !== index && normalize(name) === normalize(value))) {
    return "이미 등록된 식재료입니다.";
  }
  if (edit < 0 && names.length >= 30) return "식재료는 최대 30개까지 등록할 수 있어요.";
  return "";
}

function intro(title, sentence) {
  return '<div class="intro"><h1 id="title" tabindex="-1">' + title + '</h1><p>' + sentence + '</p></div>';
}

function showError(message) {
  screen.querySelector("#error").textContent = message;
}

function go(page) {
  state.page = page;
  state.edit = -1;
  render();
  window.scrollTo(0, 0);
  screen.querySelector("#title").focus({ preventScroll: true });
}

function ingredientsScreen() {
  const editing = state.edit >= 0;
  return `
    <div class="hero with-photo">
      <h1 id="title" tabindex="-1">냉장고에 어떤 재료가 있나요?</h1>
      <p>지금 가지고 있는 식재료를 입력해주세요.</p>
    </div>
    <div class="panel entry">
      <form id="ingredient-form">
        <label class="input-label" for="ingredient">${editing ? "식재료 이름 수정" : "식재료 이름"}</label>
        <div class="form-row">
          <input id="ingredient" type="text" autocomplete="off" placeholder="예: 계란, 감자, 양파"
            aria-describedby="error" value="${editing ? escape(state.names[state.edit]) : ""}">
          <button class="primary" type="submit">${editing ? "저장" : "재료 추가"}</button>
          ${editing ? '<button type="button" data-action="cancel">취소</button>' : ""}
        </div>
        <p class="error" id="error" role="alert"></p>
      </form>
      <div class="inventory">
        <div class="row"><h2>보유 식재료</h2><span class="quiet">${state.names.length} / 30개</span></div>
        ${state.names.length ? '<div class="tags">' + state.names.map((name, i) => `
          <span class="tag">${escape(name)}
            <button data-action="edit" data-index="${i}" aria-label="${escape(name)} 수정">수정</button>
            <button data-action="delete" data-index="${i}" aria-label="${escape(name)} 삭제">삭제</button>
          </span>`).join("") + '</div>' : '<p class="quiet">아직 등록한 재료가 없어요.</p>'}
      </div>
    </div>
    <div class="actions"><button class="primary" data-action="next">다음</button></div>`;
}

function preferenceScreen() {
  return intro("오늘은 어떤 요리를 먹고 싶나요?", "몇 가지 질문에 답하면 딱 맞는 레시피를 찾아드릴게요.") + `
    <form id="preference-form">
      <div class="questions">${questions.map(([key, title, values]) => `
        <fieldset class="panel" aria-labelledby="question-${key}">
          <h2 id="question-${key}">${title}</h2>
          <div class="choices">${[...values, noPreference].map(value => `
            <label class="choice">
              <input type="radio" name="${key}" value="${value}" ${state.preferences[key] === value ? "checked" : ""}>
              <span>${value}</span>
            </label>`).join("")}
          </div>
        </fieldset>`).join("")}
      </div>
      <p class="error" id="error" role="alert"></p>
      <div class="actions"><button type="button" data-action="pantry">이전</button><button class="primary">레시피 추천받기</button></div>
    </form>`;
}

function meta(recipe) {
  return `<div class="meta"><span class="pill">${recipe.cuisine}</span><span>${recipe.minutes}분</span><span>· ${recipe.difficulty}</span></div>`;
}

function resultCards(results) {
  return results.map(({ recipe, owned, missing }) => `
    <article class="panel recipe">
      <div><span class="pill ${missing.length ? "butter" : ""}">${missing.length ? "추가 재료 필요" : "보유 재료로 조리 가능"}</span></div>
      <h2>${recipe.name}</h2>${meta(recipe)}
      <p>${recipe.description}</p>
      <p class="quiet"><strong>보유 재료</strong> ${owned.map(([name]) => name).join(", ")}</p>
      <p class="quiet"><strong>추가 필요 재료</strong> ${missing.map(([name]) => name).join(", ") || "없음"}</p>
      ${missing.length ? '<p class="quiet">이 요리를 만들려면 추가 재료가 필요해요.</p>' : ""}
      <button class="primary" data-action="recipe" data-id="${recipe.id}" aria-label="${recipe.name} 레시피 보기">레시피 보기</button>
    </article>`).join("");
}

function resultScreen() {
  const ready = state.results.filter(result => !result.missing.length);
  const partial = state.results.filter(result => result.missing.length);
  const sections = state.results.length ? `
    <section class="result-group">
      <h2>보유 재료만으로 만들 수 있어요 <span class="pill">${ready.length}개</span></h2>
      <p class="quiet">보유 여부는 재료명 기준이에요. 조리 전 필요한 양을 확인해주세요.</p>
      ${ready.length ? '<div class="cards">' + resultCards(ready) + '</div>' : '<p class="panel">선택한 조건에서 보유 재료만으로 만들 수 있는 메뉴가 없어요.</p>'}
    </section>
    ${partial.length ? '<section class="result-group"><h2>추가 재료가 필요한 메뉴 <span class="pill butter">' + partial.length + '개</span></h2><div class="cards">' + resultCards(partial) + '</div></section>' : ""}
  ` : '<div class="panel">조건에 맞는 레시피를 찾지 못했어요. 재료나 선택 조건을 변경해보세요.</div>';
  return intro("이런 요리는 어떠세요?", "보유한 재료와 취향에 맞는 레시피를 추천해드릴게요.") +
    sections +
    '<div class="actions"><button data-action="pantry">식재료 수정</button><button data-action="preferences">조건 다시 설정</button></div>';
}

function quantity(amount, unit, servings) {
  return typeof amount === "number" ? number.format(amount * servings) + unit : amount;
}

function ingredientGroup(title, ingredients) {
  return '<h3>' + title + '</h3>' + (ingredients.length ? '<ul class="ingredients">' + ingredients.map(([name, amount, unit]) =>
    `<li><span>${name}</span><strong>${quantity(amount, unit, state.servings)}</strong></li>`).join("") + "</ul>" :
    '<p class="quiet">없음</p>');
}

function updateServings() {
  const { owned, missing } = state.recipe;
  screen.querySelector("#serving-count").textContent = state.servings + "인분";
  screen.querySelector("#amounts").innerHTML = ingredientGroup("현재 가지고 있는 재료", owned) +
    ingredientGroup("추가로 준비해야 하는 재료", missing);
  screen.querySelector('[data-action="less"]').disabled = state.servings === 1;
  screen.querySelector('[data-action="more"]').disabled = state.servings === 4;
}

function detailScreen() {
  const back = '<div class="actions"><button data-action="results">추천 목록으로</button></div>';
  if (!state.recipe) return intro("레시피 정보를 찾을 수 없어요.", "추천 목록에서 레시피를 다시 선택해주세요.") + back;
  const { recipe, missing } = state.recipe;
  return intro(recipe.name, recipe.description) + meta(recipe) + `
    <div class="detail-grid">
      <section class="panel">
        <div class="row"><h2>필요 재료</h2>
          <div class="servings">
            <button data-action="less" aria-label="인분 줄이기">−</button>
            <output id="serving-count" aria-live="polite"></output>
            <button data-action="more" aria-label="인분 늘리기">+</button>
          </div>
        </div>
        <div id="amounts"></div>
        <p class="quiet">재고 수량을 입력하지 않았으므로 재료가 충분한지는 직접 확인해주세요.</p>
        ${missing.length ? '<p class="quiet">부족한 재료를 확인한 후 조리를 시작해주세요.</p>' : ""}
      </section>
      <section class="panel">
        <h2>조리 방법</h2>
        <ol class="steps">${recipe.steps.map((step, i) => `<li><span class="pill butter">${i + 1}단계</span><span>${step}</span></li>`).join("")}</ol>
        <div class="timer">
          <div class="row"><h3>조리 타이머</h3><span id="timer-display" aria-label="남은 시간"></span></div>
          <form id="timer-form">
            <label for="timer-minutes">시간(분)</label>
            <input id="timer-minutes" name="minutes" type="number" min="1" max="120" step="1" required value="${timer.minutes ?? 5}">
            <button class="primary" id="timer-start">시작</button>
            <button type="button" data-action="timer-reset">초기화</button>
          </form>
        </div>
      </section>
    </div>` + back;
}

function render() {
  const pages = ["식재료", "선호 조건", "추천", "상세"];
  document.querySelector("#progress").innerHTML = pages.map((label, i) =>
    `<li ${i + 1 === state.page ? 'aria-current="step"' : ""} class="${i + 1 < state.page ? "done" : ""}">${label}</li>`).join("");
  document.querySelector("#phase").textContent = state.page + " / 4단계";
  screen.innerHTML = [ingredientsScreen, preferenceScreen, resultScreen, detailScreen][state.page - 1]();
  if (state.page === 4 && state.recipe) updateServings();
  updateTimer();
}

function updateTimer() {
  if (timer.endsAt) {
    timer.remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
    if (!timer.remaining) {
      timer.endsAt = 0;
      timer.finished = true;
    }
  }
  const time = [Math.floor(timer.remaining / 60), timer.remaining % 60]
    .map(part => String(part).padStart(2, "0")).join(":");
  const status = document.querySelector("#timer-status");
  const message = timer.finished ? "조리 타이머가 끝났어요." : "";
  if (status.textContent !== message) status.textContent = message;
  const display = screen.querySelector("#timer-display");
  if (!display) return;
  display.textContent = time;
  screen.querySelector("#timer-start").textContent = timer.endsAt ? "일시정지" : timer.paused ? "계속" : "시작";
  screen.querySelector("#timer-minutes").disabled = Boolean(timer.endsAt);
}

screen.addEventListener("submit", event => {
  event.preventDefault();
  if (event.target.id === "timer-form") {
    updateTimer();
    if (timer.endsAt) {
      timer.endsAt = 0;
      timer.paused = true;
    } else {
      const minutes = Number(screen.querySelector("#timer-minutes").value);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) return;
      if (!timer.paused || minutes !== timer.minutes) timer.remaining = minutes * 60;
      timer.minutes = minutes;
      timer.paused = false;
      timer.finished = false;
      timer.endsAt = Date.now() + timer.remaining * 1000;
    }
    updateTimer();
    return;
  }
  if (event.target.id === "ingredient-form") {
    const input = screen.querySelector("#ingredient");
    const value = input.value.trim();
    const error = validateName(value, state.names, state.edit);
    if (error) {
      showError(error);
      input.focus();
      return;
    }
    if (state.edit < 0) state.names.push(value);
    else state.names[state.edit] = value;
    state.edit = -1;
    render();
    screen.querySelector("#ingredient").focus();
    return;
  }
  if (questions.some(([key]) => !state.preferences[key])) {
    showError("모든 질문에 답해주세요.");
    return;
  }
  try {
    state.results = recommend(state.names, state.preferences);
    go(3);
  } catch {
    showError("레시피 정보를 불러오지 못했어요. 다시 시도해주세요.");
  }
});

screen.addEventListener("change", event => {
  if (event.target.type !== "radio") return;
  state.preferences[event.target.name] = event.target.value;
  if (questions.every(([key]) => state.preferences[key])) showError("");
});

screen.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  switch (button.dataset.action) {
    case "edit":
      state.edit = Number(button.dataset.index);
      render();
      screen.querySelector("#ingredient").select();
      break;
    case "delete": {
      const index = Number(button.dataset.index);
      const input = screen.querySelector("#ingredient");
      const draft = state.edit === index ? "" : input.value;
      state.names.splice(index, 1);
      if (state.edit === index) state.edit = -1;
      else if (state.edit > index) state.edit -= 1;
      render();
      screen.querySelector("#ingredient").value = draft;
      screen.querySelector("#ingredient").focus();
      break;
    }
    case "cancel":
      state.edit = -1;
      render();
      screen.querySelector("#ingredient").focus();
      break;
    case "next":
      if (state.edit >= 0) screen.querySelector("#ingredient-form").requestSubmit();
      if (state.edit >= 0) break;
      if (state.names.length) go(2);
      else {
        showError("식재료를 1개 이상 입력해주세요.");
        screen.querySelector("#ingredient").focus();
      }
      break;
    case "pantry": go(1); break;
    case "preferences": go(2); break;
    case "results": go(3); break;
    case "timer-reset":
      Object.assign(timer, { endsAt: 0, remaining: (timer.minutes ?? 5) * 60, paused: false, finished: false });
      updateTimer();
      break;
    case "recipe":
      state.recipe = state.results.find(item => item.recipe.id === button.dataset.id);
      state.servings = 1;
      go(4);
      break;
    case "less":
    case "more":
      state.servings += button.dataset.action === "more" ? 1 : -1;
      updateServings();
      if (button.disabled) screen.querySelector(".servings button:not(:disabled)").focus();
      break;
  }
});

render();
setInterval(updateTimer, 250);
