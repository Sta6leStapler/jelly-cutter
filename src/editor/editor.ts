import './styles.css';
import { createGameState, splitConnectedComponents, stepGame } from '../core/engine';
import { StateHistory } from '../core/history';
import {
  ALL_JELLY_COLORS,
  Direction,
  GameState,
  JellyColor,
  LevelData,
  LevelJellyDef,
  LevelWarpDef,
  Pos,
} from '../core/types';
import { TUTORIAL_STAGES } from '../levels/tutorials';
import { JELLY_THEMES } from '../render/palette';
import {
  BoardMetrics,
  createRenderAnimState,
  renderGameState,
  triggerStepAnimations,
  updateRenderAnim,
} from '../render/renderer';
import { SolveMode, SolveResult } from '../solver/solver';
import type { SolverWorkerRequest, SolverWorkerResponse } from '../solver/solver.worker';

type PaintTool = 'floor' | 'wall' | 'valley' | 'player' | 'jelly' | 'warp';

interface EditorCellJelly {
  color: JellyColor;
  /** Group tag: 0 = auto-connect same color, 1..6 = distinct separate jelly group */
  group: number;
}

interface EditorCellWarp {
  color: JellyColor | null;
  maxUses: number | null;
}

interface EditorModel {
  id: string;
  width: number;
  height: number;
  walls: Set<string>;
  valleys: Set<string>;
  player: Pos;
  jellies: Map<string, EditorCellJelly>;
  warps: Map<string, EditorCellWarp>;
}

function keyOf(x: number, y: number): string {
  return `${x},${y}`;
}

function parseKey(k: string): Pos {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
}

function createBlankModel(width = 8, height = 7): EditorModel {
  const walls = new Set<string>();
  for (let x = 0; x < width; x++) {
    walls.add(keyOf(x, 0));
    walls.add(keyOf(x, height - 1));
  }
  for (let y = 0; y < height; y++) {
    walls.add(keyOf(0, y));
    walls.add(keyOf(width - 1, y));
  }
  return {
    id: 'NEW-1',
    width,
    height,
    walls,
    valleys: new Set(),
    player: { x: 2, y: height - 2 },
    jellies: new Map(),
    warps: new Map(),
  };
}

function modelFromLevelData(level: LevelData): EditorModel {
  const walls = new Set<string>(level.walls.map((w) => keyOf(w.x, w.y)));
  const valleys = new Set<string>((level.valleys ?? []).map((v) => keyOf(v.x, v.y)));
  const jellies = new Map<string, EditorCellJelly>();
  level.jellies.forEach((j, idx) => {
    // Preserve distinct adjacent same-color jellies using unique group numbers
    const group = idx + 1;
    for (const c of j.cells) {
      jellies.set(keyOf(c.x, c.y), { color: j.color, group });
    }
  });
  const warps = new Map<string, EditorCellWarp>();
  level.warps.forEach((w) => {
    for (const c of w.cells) {
      warps.set(keyOf(c.x, c.y), {
        color: w.color ?? null,
        maxUses: w.maxUses ?? null,
      });
    }
  });
  return {
    id: level.id,
    width: level.width,
    height: level.height,
    walls,
    valleys,
    player: { ...level.player },
    jellies,
    warps,
  };
}

function modelToLevelData(model: EditorModel): LevelData {
  const walls: Pos[] = [...model.walls]
    .map(parseKey)
    .filter((p) => p.x >= 0 && p.y >= 0 && p.x < model.width && p.y < model.height)
    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

  const valleys: Pos[] = [...model.valleys]
    .map(parseKey)
    .filter(
      (p) =>
        p.x >= 0 &&
        p.y >= 0 &&
        p.x < model.width &&
        p.y < model.height &&
        !model.walls.has(keyOf(p.x, p.y)),
    )
    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

  // Bucket jellies by (color + group), then split 4-connected components
  const jellyBuckets = new Map<string, { color: JellyColor; cells: Pos[] }>();
  for (const [k, info] of model.jellies.entries()) {
    const p = parseKey(k);
    if (p.x < 0 || p.y < 0 || p.x >= model.width || p.y >= model.height) continue;
    const bKey = `${info.color}:${info.group}`;
    let bucket = jellyBuckets.get(bKey);
    if (!bucket) {
      bucket = { color: info.color, cells: [] };
      jellyBuckets.set(bKey, bucket);
    }
    bucket.cells.push(p);
  }

  const jellies: LevelJellyDef[] = [];
  for (const bucket of jellyBuckets.values()) {
    const comps = splitConnectedComponents(bucket.cells, model.width, model.height);
    for (const comp of comps) {
      jellies.push({ color: bucket.color, cells: comp });
    }
  }

  // Bucket warps by (color + maxUses), then split 4-connected components
  const warpBuckets = new Map<
    string,
    { color: JellyColor | null; maxUses: number | null; cells: Pos[] }
  >();
  for (const [k, info] of model.warps.entries()) {
    const p = parseKey(k);
    if (p.x < 0 || p.y < 0 || p.x >= model.width || p.y >= model.height) continue;
    const bKey = `${info.color ?? 'any'}:${info.maxUses ?? 'inf'}`;
    let bucket = warpBuckets.get(bKey);
    if (!bucket) {
      bucket = { color: info.color, maxUses: info.maxUses, cells: [] };
      warpBuckets.set(bKey, bucket);
    }
    bucket.cells.push(p);
  }

  const warps: LevelWarpDef[] = [];
  for (const bucket of warpBuckets.values()) {
    const comps = splitConnectedComponents(bucket.cells, model.width, model.height);
    for (const comp of comps) {
      warps.push({
        cells: comp,
        color: bucket.color,
        ...(bucket.maxUses !== null ? { maxUses: bucket.maxUses } : {}),
      });
    }
  }

  return {
    id: model.id.trim() || 'STAGE',
    width: model.width,
    height: model.height,
    walls,
    ...(valleys.length > 0 ? { valleys } : {}),
    player: { ...model.player },
    jellies,
    warps,
  };
}

const DIR_ARROWS: Record<Direction, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
};

class StageEditorApp {
  private readonly root: HTMLElement;
  private mainStages: LevelData[] = [];
  private loadedMainStageId: string | null = null;
  private model: EditorModel = createBlankModel(8, 7);
  private mode: 'edit' | 'play' = 'edit';

  // Edit tool state
  private tool: PaintTool = 'jelly';
  private jellyColor: JellyColor = 'pink';
  private jellyGroup = 0; // 0 = auto connect, 1..6 = separate group
  private warpColor: JellyColor | null = null;
  private warpMaxUses: number | null = null;
  private hoverCell: Pos | null = null;
  private lastMetrics: BoardMetrics | null = null;

  // Test play / solver playback state
  private playHistory: StateHistory | null = null;
  private anim = createRenderAnimState();
  private solverWorker: Worker | null = null;
  private solverReqId = 0;
  private solving = false;
  private lastSolveResult: SolveResult | null = null;
  private playbackIdx = 0;
  private playbackTimer: number | null = null;

  // DOM references
  private canvas!: HTMLCanvasElement;
  private canvasStatusEl!: HTMLElement;
  private solverBoxEl!: HTMLElement;
  private solverMovesEl!: HTMLElement;
  private btnSolve!: HTMLButtonElement;
  private btnCancelSolve!: HTMLButtonElement;
  private playbackControlsEl!: HTMLElement;
  private btnPlayAuto!: HTMLButtonElement;
  private playToolbarEl!: HTMLElement;
  private exportAreaEl!: HTMLTextAreaElement;
  private stagePillListEl!: HTMLElement;
  private btnSavePrimary!: HTMLButtonElement;
  private btnSaveAsNew!: HTMLButtonElement;
  private btnDeleteStage!: HTMLButtonElement;
  private saveStatusEl!: HTMLElement;
  private editingBadgeEl!: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.buildUI();
    this.startRenderLoop();
    window.addEventListener('keydown', this.handleKeyDown);
    void this.fetchMainStages(true);
  }

  private suggestNextStageId(): string {
    let maxNum = 0;
    for (const s of this.mainStages) {
      const m = /^1-(\d+)$/.exec(s.id);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    return `1-${maxNum + 1}`;
  }

  private setSaveStatus(msg: string, kind: 'idle' | 'ok' | 'err' = 'idle'): void {
    this.saveStatusEl.textContent = msg;
    this.saveStatusEl.className =
      kind === 'ok' ? 'save-status ok' : kind === 'err' ? 'save-status err' : 'save-status';
  }

  private async fetchMainStages(loadFirst = false): Promise<void> {
    try {
      const res = await fetch('/__dev/stages');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { stages: LevelData[] };
      this.mainStages = data.stages;
      if (loadFirst && this.mainStages.length > 0) {
        this.loadMainStage(this.mainStages[0]);
      } else {
        this.renderMainStagesList();
        this.updateSaveControls();
      }
    } catch {
      this.setSaveStatus(
        '開発サーバー保存 API に接続できません（npm run dev で起動してください）',
        'err',
      );
    }
  }

  private loadMainStage(stage: LevelData): void {
    this.model = modelFromLevelData(stage);
    this.loadedMainStageId = stage.id;
    this.switchMode('edit');
    this.invalidateSolve();
    this.syncMetaInputs();
    this.renderMainStagesList();
    this.updateSaveControls();
  }

  private startNewStage(): void {
    this.model = createBlankModel(8, 7);
    this.model.id = this.suggestNextStageId();
    this.loadedMainStageId = null;
    this.switchMode('edit');
    this.invalidateSolve();
    this.syncMetaInputs();
    this.renderMainStagesList();
    this.updateSaveControls();
    this.setSaveStatus(`新規ステージ "${this.model.id}" を作成中です。編集後に反映できます。`);
  }

  private renderMainStagesList(): void {
    this.stagePillListEl.innerHTML = '';
    for (const st of this.mainStages) {
      const btn = document.createElement('button');
      btn.className = 'stage-pill' + (st.id === this.loadedMainStageId ? ' active' : '');
      btn.textContent = st.id;
      btn.title = `本編ステージ ${st.id} を読み込む`;
      btn.addEventListener('click', () => {
        this.loadMainStage(st);
        this.setSaveStatus(`既存ステージ "${st.id}" を読み込みました。`);
      });
      this.stagePillListEl.appendChild(btn);
    }
  }

  private updateSaveControls(): void {
    const curId = this.model.id.trim();
    const existsById = this.mainStages.some((s) => s.id === curId);
    const loadedIdx =
      this.loadedMainStageId !== null
        ? this.mainStages.findIndex((s) => s.id === this.loadedMainStageId)
        : -1;

    if (this.loadedMainStageId !== null && loadedIdx !== -1) {
      this.editingBadgeEl.textContent =
        curId === this.loadedMainStageId
          ? `編集中：既存ステージ ${this.loadedMainStageId}`
          : `編集中：既存 ${this.loadedMainStageId}（ID変更 → ${curId || '未入力'}）`;
      this.btnSavePrimary.textContent =
        curId === this.loadedMainStageId
          ? `💾 ${this.loadedMainStageId} を上書き保存`
          : `💾 ${this.loadedMainStageId} → ${curId || '?'} で上書き`;
      this.btnSavePrimary.disabled = curId.length === 0;

      // Offer "Add as new" when user changed the ID to a brand-new ID
      const canSaveAsNew = curId.length > 0 && !existsById;
      this.btnSaveAsNew.style.display = canSaveAsNew ? 'inline-block' : 'none';
      this.btnSaveAsNew.textContent = `➕ "${curId}" として新規追加`;

      this.btnDeleteStage.disabled = this.mainStages.length <= 1;
    } else {
      this.editingBadgeEl.textContent = existsById
        ? `新規編集中（既存ID "${curId}" と一致）`
        : `新規ステージ編集中`;
      this.btnSavePrimary.textContent = existsById
        ? `💾 既存 "${curId}" を上書き保存`
        : `➕ "${curId || '?'}" を新規追加`;
      this.btnSavePrimary.disabled = curId.length === 0;
      this.btnSaveAsNew.style.display = 'none';
      this.btnDeleteStage.disabled = true;
    }
  }

  private async saveToMainStages(asNew = false): Promise<void> {
    const level = modelToLevelData(this.model);
    if (!level.id) {
      this.setSaveStatus('ステージ ID を入力してください。', 'err');
      return;
    }
    if (level.jellies.length === 0) {
      const ok = window.confirm('ゼリーが1つも配置されていませんが、このまま保存しますか？');
      if (!ok) return;
    }

    const targetId = asNew ? null : this.loadedMainStageId;
    if (
      targetId === null &&
      this.mainStages.some((s) => s.id === level.id) &&
      !window.confirm(`既存ステージ "${level.id}" を上書き保存しますか？`)
    ) {
      return;
    }

    try {
      const res = await fetch('/__dev/stages/upsert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ level, targetId }),
      });
      const data = (await res.json()) as {
        action?: 'added' | 'updated';
        stages?: LevelData[];
        error?: string;
      };
      if (!res.ok || !data.stages) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      this.mainStages = data.stages;
      this.loadedMainStageId = level.id;
      this.renderMainStagesList();
      this.updateSaveControls();
      this.setSaveStatus(
        data.action === 'added'
          ? `✅ 新規ステージ "${level.id}" を本編ステージに追加しました！（stages.json 保存済み）`
          : `✅ 既存ステージ "${level.id}" を上書き保存しました！（stages.json 保存済み）`,
        'ok',
      );
    } catch (err) {
      this.setSaveStatus(
        `保存に失敗しました: ${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    }
  }

  private async deleteCurrentMainStage(): Promise<void> {
    const id = this.loadedMainStageId;
    if (!id) return;
    if (!window.confirm(`本編ステージ "${id}" を削除しますか？（この操作は元に戻せません）`)) {
      return;
    }
    try {
      const res = await fetch('/__dev/stages/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = (await res.json()) as { stages?: LevelData[]; error?: string };
      if (!res.ok || !data.stages) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      this.mainStages = data.stages;
      if (this.mainStages.length > 0) {
        this.loadMainStage(this.mainStages[0]);
      } else {
        this.startNewStage();
      }
      this.setSaveStatus(`🗑️ ステージ "${id}" を削除しました。`, 'ok');
    } catch (err) {
      this.setSaveStatus(
        `削除に失敗しました: ${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    }
  }

  private getCurrentRenderState(): GameState {
    if (this.mode === 'play' && this.playHistory) {
      return this.playHistory.current;
    }
    return createGameState(modelToLevelData(this.model));
  }

  private invalidateSolve(): void {
    this.stopPlayback();
    this.lastSolveResult = null;
    this.renderSolverUI();
  }

  private stopPlayback(): void {
    if (this.playbackTimer !== null) {
      window.clearInterval(this.playbackTimer);
      this.playbackTimer = null;
    }
    if (this.btnPlayAuto) {
      this.btnPlayAuto.textContent = '▶ 自動再生';
    }
  }

  private switchMode(next: 'edit' | 'play'): void {
    this.stopPlayback();
    this.mode = next;
    if (next === 'play') {
      const level = modelToLevelData(this.model);
      this.playHistory = new StateHistory(createGameState(level));
      this.anim = createRenderAnimState();
    } else {
      this.playHistory = null;
    }
    this.updateModeButtons();
    this.updateCanvasStatus();
  }

  private buildUI(): void {
    this.root.innerHTML = '';

    // ===== Header =====
    const header = document.createElement('header');
    header.className = 'ed-header';

    const hLeft = document.createElement('div');
    hLeft.className = 'ed-header-left';
    hLeft.innerHTML = `<span class="ed-title">🧪 ステージエディター & ソルバー</span><span class="ed-badge">DEV ONLY</span>`;

    const modeSwitch = document.createElement('div');
    modeSwitch.className = 'ed-mode-switch';
    const btnEditMode = document.createElement('button');
    btnEditMode.className = 'ed-mode-btn active';
    btnEditMode.id = 'btn-mode-edit';
    btnEditMode.textContent = '✏️ 編集モード';
    btnEditMode.addEventListener('click', () => this.switchMode('edit'));

    const btnPlayMode = document.createElement('button');
    btnPlayMode.className = 'ed-mode-btn';
    btnPlayMode.id = 'btn-mode-play';
    btnPlayMode.textContent = '▶ テストプレイ';
    btnPlayMode.addEventListener('click', () => this.switchMode('play'));

    modeSwitch.append(btnEditMode, btnPlayMode);
    hLeft.appendChild(modeSwitch);

    const hRight = document.createElement('div');
    hRight.className = 'ed-header-right';

    const tutSelect = document.createElement('select');
    tutSelect.className = 'ed-select';
    tutSelect.style.width = 'auto';
    tutSelect.innerHTML = `<option value="">チュートリアル雛形...</option>`;
    TUTORIAL_STAGES.forEach((st, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${st.id}`;
      tutSelect.appendChild(opt);
    });
    tutSelect.addEventListener('change', () => {
      const idx = Number(tutSelect.value);
      if (tutSelect.value !== '' && TUTORIAL_STAGES[idx]) {
        this.model = modelFromLevelData(TUTORIAL_STAGES[idx]);
        this.model.id = this.suggestNextStageId();
        this.loadedMainStageId = null;
        this.switchMode('edit');
        this.invalidateSolve();
        this.syncMetaInputs();
        this.renderMainStagesList();
        this.updateSaveControls();
        this.setSaveStatus(`チュートリアルを雛形として読み込みました（新規ID: ${this.model.id}）。`);
      }
      tutSelect.value = '';
    });

    const btnNew = document.createElement('button');
    btnNew.className = 'ed-btn';
    btnNew.textContent = '＋ 新規ステージ';
    btnNew.addEventListener('click', () => this.startNewStage());

    const linkGame = document.createElement('a');
    linkGame.href = './index.html';
    linkGame.className = 'ed-btn';
    linkGame.style.textDecoration = 'none';
    linkGame.textContent = '🎮 ゲーム画面へ';

    hRight.append(tutSelect, btnNew, linkGame);
    header.append(hLeft, hRight);
    this.root.appendChild(header);

    // ===== 3-Column Layout =====
    const layout = document.createElement('div');
    layout.className = 'ed-layout';

    // ----- Left Panel: Meta + Size + Tools -----
    const leftPanel = document.createElement('aside');
    leftPanel.className = 'ed-panel';

    // Stage Info Section (ID only)
    const secMeta = document.createElement('div');
    secMeta.className = 'ed-section';
    secMeta.innerHTML = `<h3 class="ed-section-title">ステージ情報</h3>`;
    const idField = document.createElement('div');
    idField.className = 'ed-field';
    idField.innerHTML = `
      <label>ステージ ID</label>
      <input id="inp-id" class="ed-input" type="text" />
    `;
    secMeta.append(idField);

    // Grid Size Section
    const secSize = document.createElement('div');
    secSize.className = 'ed-section';
    secSize.innerHTML = `<h3 class="ed-section-title">グリッドサイズ</h3>`;
    const rowSize = document.createElement('div');
    rowSize.className = 'ed-row';
    rowSize.innerHTML = `
      <div class="ed-field">
        <label>幅 (4-16)</label>
        <input id="inp-w" class="ed-input" type="number" min="4" max="16" />
      </div>
      <div class="ed-field">
        <label>高さ (4-16)</label>
        <input id="inp-h" class="ed-input" type="number" min="4" max="16" />
      </div>
      <button id="btn-resize" class="ed-btn" style="align-self:flex-end">変更</button>
    `;
    const btnBorderWalls = document.createElement('button');
    btnBorderWalls.className = 'ed-btn';
    btnBorderWalls.textContent = '外周を壁で囲む';
    btnBorderWalls.addEventListener('click', () => {
      for (let x = 0; x < this.model.width; x++) {
        this.paintCell(x, 0, 'wall');
        this.paintCell(x, this.model.height - 1, 'wall');
      }
      for (let y = 0; y < this.model.height; y++) {
        this.paintCell(0, y, 'wall');
        this.paintCell(this.model.width - 1, y, 'wall');
      }
      this.invalidateSolve();
    });
    secSize.append(rowSize, btnBorderWalls);

    // Tools Section
    const secTools = document.createElement('div');
    secTools.className = 'ed-section';
    secTools.innerHTML = `<h3 class="ed-section-title">配置ツール（左ドラッグ配置 / 右クリック消去）</h3>`;

    const toolGrid = document.createElement('div');
    toolGrid.className = 'tool-grid';
    const toolsDef: Array<{ id: PaintTool; label: string }> = [
      { id: 'jelly', label: '🍮 ゼリー' },
      { id: 'wall', label: '🧱 壁 (#)' },
      { id: 'valley', label: '🕳️ 谷 (~)' },
      { id: 'warp', label: '🌀 転送ポイント' },
      { id: 'player', label: '🙂 プレイヤー' },
      { id: 'floor', label: '🧹 床（消去）' },
    ];
    const toolButtons = new Map<PaintTool, HTMLButtonElement>();
    for (const t of toolsDef) {
      const b = document.createElement('button');
      b.className = 'tool-btn' + (t.id === this.tool ? ' active' : '');
      b.textContent = t.label;
      b.addEventListener('click', () => {
        this.tool = t.id;
        toolButtons.forEach((btn, k) => btn.classList.toggle('active', k === this.tool));
        syncToolOptions();
      });
      toolButtons.set(t.id, b);
      toolGrid.appendChild(b);
    }
    secTools.appendChild(toolGrid);

    // Jelly options sub-box
    const jellyOptsEl = document.createElement('div');
    jellyOptsEl.className = 'ed-section';
    jellyOptsEl.style.paddingBottom = '4px';
    jellyOptsEl.innerHTML = `<h3 class="ed-section-title">ゼリー設定</h3>`;

    const jellySwatches = document.createElement('div');
    jellySwatches.className = 'color-swatches';
    const jellySwatchMap = new Map<JellyColor, HTMLButtonElement>();
    for (const c of ALL_JELLY_COLORS) {
      const sw = document.createElement('button');
      sw.className = 'swatch' + (c === this.jellyColor ? ' active' : '');
      sw.style.background = JELLY_THEMES[c].fill;
      sw.title = JELLY_THEMES[c].label;
      sw.addEventListener('click', () => {
        this.jellyColor = c;
        this.tool = 'jelly';
        toolButtons.forEach((btn, k) => btn.classList.toggle('active', k === this.tool));
        jellySwatchMap.forEach((el, k) => el.classList.toggle('active', k === c));
        syncToolOptions();
      });
      jellySwatchMap.set(c, sw);
      jellySwatches.appendChild(sw);
    }

    const groupField = document.createElement('div');
    groupField.className = 'ed-field';
    groupField.innerHTML = `
      <label>同色ゼリーの結合グループ</label>
      <select id="sel-jelly-group" class="ed-select">
        <option value="0">自動結合（隣と同じ塊にする）</option>
        <option value="1">別グループ #1（隣と分離して配置）</option>
        <option value="2">別グループ #2</option>
        <option value="3">別グループ #3</option>
        <option value="4">別グループ #4</option>
        <option value="5">別グループ #5</option>
      </select>
    `;
    jellyOptsEl.append(jellySwatches, groupField);

    // Warp options sub-box
    const warpOptsEl = document.createElement('div');
    warpOptsEl.className = 'ed-section';
    warpOptsEl.style.paddingBottom = '4px';
    warpOptsEl.innerHTML = `<h3 class="ed-section-title">転送ポイント設定</h3>`;

    const warpSwatches = document.createElement('div');
    warpSwatches.className = 'color-swatches';
    const warpSwatchButtons: Array<{ color: JellyColor | null; el: HTMLButtonElement }> = [];

    const anyBtn = document.createElement('button');
    anyBtn.className = 'swatch any-color active';
    anyBtn.textContent = '全';
    anyBtn.title = '全色OK';
    anyBtn.addEventListener('click', () => {
      this.warpColor = null;
      warpSwatchButtons.forEach((x) => x.el.classList.toggle('active', x.color === null));
    });
    warpSwatchButtons.push({ color: null, el: anyBtn });
    warpSwatches.appendChild(anyBtn);

    for (const c of ALL_JELLY_COLORS) {
      const sw = document.createElement('button');
      sw.className = 'swatch';
      sw.style.background = JELLY_THEMES[c].fill;
      sw.title = `${JELLY_THEMES[c].label}専用`;
      sw.addEventListener('click', () => {
        this.warpColor = c;
        warpSwatchButtons.forEach((x) => x.el.classList.toggle('active', x.color === c));
      });
      warpSwatchButtons.push({ color: c, el: sw });
      warpSwatches.appendChild(sw);
    }

    const usesField = document.createElement('div');
    usesField.className = 'ed-field';
    usesField.innerHTML = `
      <label>利用回数制限（任意）</label>
      <select id="sel-warp-uses" class="ed-select">
        <option value="">無制限（標準）</option>
        <option value="1">1回まで</option>
        <option value="2">2回まで</option>
        <option value="3">3回まで</option>
        <option value="4">4回まで</option>
      </select>
    `;
    warpOptsEl.append(warpSwatches, usesField);

    const syncToolOptions = () => {
      jellyOptsEl.style.display = this.tool === 'jelly' ? 'flex' : 'none';
      warpOptsEl.style.display = this.tool === 'warp' ? 'flex' : 'none';
    };
    syncToolOptions();

    leftPanel.append(secMeta, secSize, secTools, jellyOptsEl, warpOptsEl);

    // ----- Center Panel: Canvas -----
    const centerPanel = document.createElement('main');
    centerPanel.className = 'ed-center';

    const canvasBar = document.createElement('div');
    canvasBar.className = 'ed-canvas-bar';
    this.canvasStatusEl = document.createElement('span');
    this.playToolbarEl = document.createElement('div');
    this.playToolbarEl.className = 'ed-row';
    const btnPlayUndo = document.createElement('button');
    btnPlayUndo.className = 'ed-btn';
    btnPlayUndo.textContent = '↩ Undo (Z)';
    btnPlayUndo.addEventListener('click', () => this.doPlayUndo());
    const btnPlayRedo = document.createElement('button');
    btnPlayRedo.className = 'ed-btn';
    btnPlayRedo.textContent = '↪ Redo (Y)';
    btnPlayRedo.addEventListener('click', () => this.doPlayRedo());
    const btnPlayReset = document.createElement('button');
    btnPlayReset.className = 'ed-btn';
    btnPlayReset.textContent = '↻ Reset (R)';
    btnPlayReset.addEventListener('click', () => this.doPlayReset());
    this.playToolbarEl.append(btnPlayUndo, btnPlayRedo, btnPlayReset);
    canvasBar.append(this.canvasStatusEl, this.playToolbarEl);

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'ed-canvas-wrap';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'ed-canvas';
    canvasWrap.appendChild(this.canvas);
    centerPanel.append(canvasBar, canvasWrap);

    // ----- Right Panel: Main Stages Save + Solver + Export/Import -----
    const rightPanel = document.createElement('aside');
    rightPanel.className = 'ed-panel';

    // Main Stages Management & Save Section
    const secSave = document.createElement('div');
    secSave.className = 'ed-section';
    secSave.innerHTML = `<h3 class="ed-section-title">本編ステージへ反映（追加 / 修正）</h3>`;

    this.stagePillListEl = document.createElement('div');
    this.stagePillListEl.className = 'stage-pill-list';

    this.editingBadgeEl = document.createElement('div');
    this.editingBadgeEl.className = 'ed-note';
    this.editingBadgeEl.style.fontWeight = '700';

    const saveBtnRow = document.createElement('div');
    saveBtnRow.className = 'ed-row';
    this.btnSavePrimary = document.createElement('button');
    this.btnSavePrimary.className = 'ed-btn green';
    this.btnSavePrimary.style.flex = '1';
    this.btnSavePrimary.textContent = '💾 本編ステージへ保存';
    this.btnSavePrimary.addEventListener('click', () => void this.saveToMainStages(false));
    saveBtnRow.appendChild(this.btnSavePrimary);

    this.btnSaveAsNew = document.createElement('button');
    this.btnSaveAsNew.className = 'ed-btn blue';
    this.btnSaveAsNew.style.display = 'none';
    this.btnSaveAsNew.addEventListener('click', () => void this.saveToMainStages(true));

    const manageRow = document.createElement('div');
    manageRow.className = 'ed-row';
    const sortHint = document.createElement('span');
    sortHint.className = 'ed-note';
    sortHint.textContent = '※ ID順で自動ソート';

    this.btnDeleteStage = document.createElement('button');
    this.btnDeleteStage.className = 'ed-btn danger';
    this.btnDeleteStage.style.marginLeft = 'auto';
    this.btnDeleteStage.textContent = '🗑️ 削除';
    this.btnDeleteStage.addEventListener('click', () => void this.deleteCurrentMainStage());

    manageRow.append(sortHint, this.btnDeleteStage);

    this.saveStatusEl = document.createElement('div');
    this.saveStatusEl.className = 'save-status';
    this.saveStatusEl.textContent = '既存ステージを選んで修正、または「＋ 新規ステージ」で追加できます。';

    secSave.append(
      this.stagePillListEl,
      this.editingBadgeEl,
      saveBtnRow,
      this.btnSaveAsNew,
      manageRow,
      this.saveStatusEl,
    );

    // Solver Section
    const secSolver = document.createElement('div');
    secSolver.className = 'ed-section';
    secSolver.innerHTML = `<h3 class="ed-section-title">クリア検証ソルバー（詰み判定つき）</h3>`;

    const modeRow = document.createElement('div');
    modeRow.className = 'ed-row';
    modeRow.innerHTML = `
      <div class="ed-field">
        <label>探索モード</label>
        <select id="sel-solver-mode" class="ed-select">
          <option value="fast" selected>⚡ 高速探索（A*・推奨）</option>
          <option value="optimal">🎯 最短プッシュ探索（BFS）</option>
        </select>
      </div>
    `;

    const limitRow = document.createElement('div');
    limitRow.className = 'ed-row';
    limitRow.innerHTML = `
      <div class="ed-field">
        <label>探索状態の上限（直接入力可）</label>
        <input id="inp-solver-limit" class="ed-input" type="number" min="1000" step="50000" value="300000" />
      </div>
    `;

    const presetLimitRow = document.createElement('div');
    presetLimitRow.className = 'limit-presets';
    const limitPresets: Array<{ label: string; value: number }> = [
      { label: '10万', value: 100_000 },
      { label: '30万', value: 300_000 },
      { label: '100万', value: 1_000_000 },
      { label: '300万', value: 3_000_000 },
      { label: '500万', value: 5_000_000 },
    ];
    for (const p of limitPresets) {
      const pb = document.createElement('button');
      pb.type = 'button';
      pb.className = 'stage-pill';
      pb.textContent = p.label;
      pb.addEventListener('click', () => {
        const inp = this.root.querySelector<HTMLInputElement>('#inp-solver-limit');
        if (inp) inp.value = String(p.value);
      });
      presetLimitRow.appendChild(pb);
    }

    const solveBtns = document.createElement('div');
    solveBtns.className = 'ed-row';
    this.btnSolve = document.createElement('button');
    this.btnSolve.className = 'ed-btn primary';
    this.btnSolve.style.flex = '1';
    this.btnSolve.textContent = '🔍 クリア検証を実行';
    this.btnSolve.addEventListener('click', () => this.runSolver());

    this.btnCancelSolve = document.createElement('button');
    this.btnCancelSolve.className = 'ed-btn danger';
    this.btnCancelSolve.textContent = '⏹ 中断';
    this.btnCancelSolve.style.display = 'none';
    this.btnCancelSolve.addEventListener('click', () => this.cancelSolver());
    solveBtns.append(this.btnSolve, this.btnCancelSolve);

    this.solverBoxEl = document.createElement('div');
    this.solverBoxEl.className = 'solver-box';
    this.solverBoxEl.textContent = 'ボタンを押すと現在のステージがクリア可能か自動で検証します。';

    this.solverMovesEl = document.createElement('div');
    this.solverMovesEl.className = 'moves-preview';
    this.solverMovesEl.style.display = 'none';

    this.playbackControlsEl = document.createElement('div');
    this.playbackControlsEl.className = 'ed-row';
    this.playbackControlsEl.style.display = 'none';

    const btnPbStart = document.createElement('button');
    btnPbStart.className = 'ed-btn';
    btnPbStart.textContent = '⏮ 最初';
    btnPbStart.addEventListener('click', () => this.resetPlayback());

    this.btnPlayAuto = document.createElement('button');
    this.btnPlayAuto.className = 'ed-btn green';
    this.btnPlayAuto.style.flex = '1';
    this.btnPlayAuto.textContent = '▶ 自動再生';
    this.btnPlayAuto.addEventListener('click', () => this.toggleAutoPlayback());

    const btnPbStep = document.createElement('button');
    btnPbStep.className = 'ed-btn blue';
    btnPbStep.textContent = '⏭ 1手';
    btnPbStep.addEventListener('click', () => this.stepPlayback());

    this.playbackControlsEl.append(btnPbStart, this.btnPlayAuto, btnPbStep);

    secSolver.append(
      modeRow,
      limitRow,
      presetLimitRow,
      solveBtns,
      this.solverBoxEl,
      this.solverMovesEl,
      this.playbackControlsEl,
    );

    // Export / Import Section
    const secIO = document.createElement('div');
    secIO.className = 'ed-section';
    secIO.innerHTML = `<h3 class="ed-section-title">データ書き出し / 読み込み</h3>`;

    const ioBtns1 = document.createElement('div');
    ioBtns1.className = 'ed-row';
    const btnGenJson = document.createElement('button');
    btnGenJson.className = 'ed-btn';
    btnGenJson.style.flex = '1';
    btnGenJson.textContent = 'JSON出力 & コピー';
    btnGenJson.addEventListener('click', () => {
      const json = JSON.stringify(modelToLevelData(this.model), null, 2);
      this.exportAreaEl.value = json;
      void navigator.clipboard?.writeText(json);
    });

    const btnDownload = document.createElement('button');
    btnDownload.className = 'ed-btn';
    btnDownload.textContent = '💾 保存';
    btnDownload.addEventListener('click', () => {
      const data = modelToLevelData(this.model);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${data.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
    ioBtns1.append(btnGenJson, btnDownload);

    const ioBtns2 = document.createElement('div');
    ioBtns2.className = 'ed-row';
    const btnImport = document.createElement('button');
    btnImport.className = 'ed-btn blue';
    btnImport.style.flex = '1';
    btnImport.textContent = '📥 下のJSONを読み込む';
    btnImport.addEventListener('click', () => {
      try {
        const parsed = JSON.parse(this.exportAreaEl.value) as LevelData;
        if (!parsed.width || !parsed.height || !parsed.player) {
          throw new Error('width / height / player が不足しています');
        }
        this.model = modelFromLevelData(parsed);
        this.loadedMainStageId = this.mainStages.some((s) => s.id === parsed.id)
          ? parsed.id
          : null;
        this.switchMode('edit');
        this.invalidateSolve();
        this.syncMetaInputs();
        this.renderMainStagesList();
        this.updateSaveControls();
      } catch (err) {
        alert(`JSONの読み込みに失敗しました: ${(err as Error).message}`);
      }
    });
    ioBtns2.appendChild(btnImport);

    this.exportAreaEl = document.createElement('textarea');
    this.exportAreaEl.className = 'ed-textarea';
    this.exportAreaEl.placeholder = '書き出したJSONが表示されます。ここにJSONを貼り付けて読み込むこともできます。';

    const note = document.createElement('p');
    note.className = 'ed-note';
    note.textContent =
      '※ 上の「本編ステージへ反映」で src/levels/stages.json に直接保存されます（JSON出力はバックアップ・共有用です）。';

    secIO.append(ioBtns1, ioBtns2, this.exportAreaEl, note);

    rightPanel.append(secSave, secSolver, secIO);
    layout.append(leftPanel, centerPanel, rightPanel);
    this.root.appendChild(layout);

    // Wire inputs
    const inpId = this.root.querySelector<HTMLInputElement>('#inp-id')!;
    const inpW = this.root.querySelector<HTMLInputElement>('#inp-w')!;
    const inpH = this.root.querySelector<HTMLInputElement>('#inp-h')!;
    const btnResize = this.root.querySelector<HTMLButtonElement>('#btn-resize')!;
    const selGroup = this.root.querySelector<HTMLSelectElement>('#sel-jelly-group')!;
    const selUses = this.root.querySelector<HTMLSelectElement>('#sel-warp-uses')!;

    inpId.addEventListener('input', () => {
      this.model.id = inpId.value;
      this.updateSaveControls();
    });

    selGroup.addEventListener('change', () => {
      this.jellyGroup = Number(selGroup.value);
    });
    selUses.addEventListener('change', () => {
      this.warpMaxUses = selUses.value === '' ? null : Number(selUses.value);
    });

    btnResize.addEventListener('click', () => {
      const nw = Math.max(4, Math.min(16, Math.floor(Number(inpW.value) || 8)));
      const nh = Math.max(4, Math.min(16, Math.floor(Number(inpH.value) || 7)));
      this.resizeModel(nw, nh);
      this.syncMetaInputs();
    });

    this.syncMetaInputs();
    this.attachCanvasEvents();
    this.updateModeButtons();
    this.updateCanvasStatus();
  }

  private syncMetaInputs(): void {
    const inpId = this.root.querySelector<HTMLInputElement>('#inp-id');
    const inpW = this.root.querySelector<HTMLInputElement>('#inp-w');
    const inpH = this.root.querySelector<HTMLInputElement>('#inp-h');
    if (inpId) inpId.value = this.model.id;
    if (inpW) inpW.value = String(this.model.width);
    if (inpH) inpH.value = String(this.model.height);
  }

  private resizeModel(newW: number, newH: number): void {
    this.model.width = newW;
    this.model.height = newH;
    // Clamp player
    this.model.player = {
      x: Math.min(newW - 1, this.model.player.x),
      y: Math.min(newH - 1, this.model.player.y),
    };
    // Prune out-of-bounds entries
    for (const k of [...this.model.walls]) {
      const p = parseKey(k);
      if (p.x >= newW || p.y >= newH) this.model.walls.delete(k);
    }
    for (const k of [...this.model.valleys]) {
      const p = parseKey(k);
      if (p.x >= newW || p.y >= newH) this.model.valleys.delete(k);
    }
    for (const k of [...this.model.jellies.keys()]) {
      const p = parseKey(k);
      if (p.x >= newW || p.y >= newH) this.model.jellies.delete(k);
    }
    for (const k of [...this.model.warps.keys()]) {
      const p = parseKey(k);
      if (p.x >= newW || p.y >= newH) this.model.warps.delete(k);
    }
    this.invalidateSolve();
  }

  private updateModeButtons(): void {
    const bEdit = this.root.querySelector('#btn-mode-edit');
    const bPlay = this.root.querySelector('#btn-mode-play');
    bEdit?.classList.toggle('active', this.mode === 'edit');
    bPlay?.classList.toggle('active', this.mode === 'play');
    this.playToolbarEl.style.display = this.mode === 'play' ? 'flex' : 'none';
    this.canvas.style.cursor = this.mode === 'edit' ? 'crosshair' : 'default';
  }

  private updateCanvasStatus(): void {
    if (this.mode === 'play' && this.playHistory) {
      const s = this.playHistory.current;
      this.canvasStatusEl.textContent = s.failed
        ? `😱 谷に落下しました（クリア不能） — Undo (Z) / Reset (R) でやり直せます`
        : s.cleared
          ? `🎉 クリア！ (${s.moves} 手) — 編集モードへ戻るかリセットできます`
          : `テストプレイ中（矢印 / WASDで移動）｜ ${s.moves} 手 ｜ 残りゼリー: ${s.jellies.length}`;
    } else {
      const posTxt = this.hoverCell ? `(${this.hoverCell.x}, ${this.hoverCell.y})` : '-';
      this.canvasStatusEl.textContent = `編集モード｜ マップ ${this.model.width}×${this.model.height} ｜ 座標: ${posTxt}`;
    }
  }

  private clientToCell(clientX: number, clientY: number): Pos | null {
    if (!this.lastMetrics) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const gx = Math.floor((x - this.lastMetrics.offsetX) / this.lastMetrics.cellSize);
    const gy = Math.floor((y - this.lastMetrics.offsetY) / this.lastMetrics.cellSize);
    if (gx < 0 || gy < 0 || gx >= this.model.width || gy >= this.model.height) return null;
    return { x: gx, y: gy };
  }

  private paintCell(x: number, y: number, toolOverride?: PaintTool): void {
    const t = toolOverride ?? this.tool;
    const k = keyOf(x, y);

    if (t === 'floor') {
      this.model.walls.delete(k);
      this.model.valleys.delete(k);
      this.model.jellies.delete(k);
      this.model.warps.delete(k);
    } else if (t === 'wall') {
      if (this.model.player.x === x && this.model.player.y === y) return;
      this.model.walls.add(k);
      this.model.valleys.delete(k);
      this.model.jellies.delete(k);
      this.model.warps.delete(k);
    } else if (t === 'valley') {
      if (this.model.player.x === x && this.model.player.y === y) return;
      this.model.walls.delete(k);
      this.model.valleys.add(k);
      this.model.warps.delete(k);
    } else if (t === 'player') {
      this.model.walls.delete(k);
      this.model.valleys.delete(k);
      this.model.jellies.delete(k);
      this.model.player = { x, y };
    } else if (t === 'jelly') {
      if (this.model.player.x === x && this.model.player.y === y) return;
      this.model.walls.delete(k);
      this.model.jellies.set(k, {
        color: this.jellyColor,
        group: this.jellyGroup,
      });
    } else if (t === 'warp') {
      this.model.walls.delete(k);
      this.model.valleys.delete(k);
      this.model.warps.set(k, {
        color: this.warpColor,
        maxUses: this.warpMaxUses,
      });
    }
  }

  private attachCanvasEvents(): void {
    let painting = false;
    let paintButton = 0;

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'edit') return;
      const cell = this.clientToCell(e.clientX, e.clientY);
      if (!cell) return;
      painting = true;
      paintButton = e.button;
      this.canvas.setPointerCapture(e.pointerId);
      this.paintCell(cell.x, cell.y, paintButton === 2 ? 'floor' : undefined);
      this.invalidateSolve();
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const cell = this.clientToCell(e.clientX, e.clientY);
      this.hoverCell = cell;
      if (this.mode === 'edit') {
        this.updateCanvasStatus();
        if (painting && cell) {
          this.paintCell(cell.x, cell.y, paintButton === 2 ? 'floor' : undefined);
          this.invalidateSolve();
        }
      }
    });

    const stopPaint = () => {
      painting = false;
    };
    this.canvas.addEventListener('pointerup', stopPaint);
    this.canvas.addEventListener('pointercancel', stopPaint);
    this.canvas.addEventListener('pointerleave', () => {
      this.hoverCell = null;
      if (this.mode === 'edit') this.updateCanvasStatus();
    });
  }

  private doPlayMove(dir: Direction): void {
    if (this.mode !== 'play' || !this.playHistory) return;
    const res = stepGame(this.playHistory.current, dir);
    triggerStepAnimations(this.anim, res.events, this.playHistory.current.map.width);
    if (res.changed) {
      this.playHistory.push(res.state);
      this.updateCanvasStatus();
    }
  }

  private doPlayUndo(): void {
    if (this.mode !== 'play' || !this.playHistory) return;
    if (this.playHistory.undo()) {
      this.anim.move = null;
      this.updateCanvasStatus();
    }
  }

  private doPlayRedo(): void {
    if (this.mode !== 'play' || !this.playHistory) return;
    if (this.playHistory.redo()) {
      this.anim.move = null;
      this.updateCanvasStatus();
    }
  }

  private doPlayReset(): void {
    if (this.mode !== 'play' || !this.playHistory) return;
    this.stopPlayback();
    this.playHistory.reset();
    this.anim = createRenderAnimState();
    this.playbackIdx = 0;
    this.updateCanvasStatus();
  }

  private readonly handleKeyDown = (e: KeyboardEvent) => {
    if (this.mode !== 'play') return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    let dir: Direction | null = null;
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') dir = 'up';
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') dir = 'down';
    else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') dir = 'left';
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dir = 'right';
    else if (e.key === 'z' || e.key === 'Z') {
      e.preventDefault();
      if (e.shiftKey) this.doPlayRedo();
      else this.doPlayUndo();
      return;
    } else if (e.key === 'y' || e.key === 'Y') {
      e.preventDefault();
      this.doPlayRedo();
      return;
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      this.doPlayUndo();
      return;
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      this.doPlayReset();
      return;
    }
    if (dir) {
      e.preventDefault();
      this.stopPlayback();
      this.doPlayMove(dir);
    }
  };

  // ===== Web Worker Solver =====
  private runSolver(): void {
    this.cancelSolver();
    this.stopPlayback();

    const level = modelToLevelData(this.model);
    const modeSel = this.root.querySelector<HTMLSelectElement>('#sel-solver-mode');
    const mode: SolveMode = modeSel?.value === 'optimal' ? 'optimal' : 'fast';
    const limitInp = this.root.querySelector<HTMLInputElement>('#inp-solver-limit');
    const parsedLimit = Math.floor(Number(limitInp?.value));
    const maxStates = Number.isFinite(parsedLimit) && parsedLimit >= 1000 ? parsedLimit : 300_000;
    if (limitInp) limitInp.value = String(maxStates);

    this.solving = true;
    this.lastSolveResult = null;
    this.btnSolve.disabled = true;
    this.btnCancelSolve.style.display = 'inline-block';
    this.solverBoxEl.className = 'solver-box';
    this.solverBoxEl.textContent = '探索中... (0 状態)';
    this.solverMovesEl.style.display = 'none';
    this.playbackControlsEl.style.display = 'none';

    const worker = new Worker(new URL('../solver/solver.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.solverWorker = worker;
    const reqId = ++this.solverReqId;

    worker.onmessage = (ev: MessageEvent<SolverWorkerResponse>) => {
      if (ev.data.id !== this.solverReqId) return;
      if (ev.data.type === 'progress') {
        this.solverBoxEl.textContent = `探索中... ${ev.data.explored.toLocaleString()} 状態（詰み枝刈り ${ev.data.pruned.toLocaleString()} / 深さ ${ev.data.depth}）`;
      } else if (ev.data.type === 'result') {
        this.solving = false;
        this.lastSolveResult = ev.data.result;
        this.btnSolve.disabled = false;
        this.btnCancelSolve.style.display = 'none';
        worker.terminate();
        this.solverWorker = null;
        this.renderSolverUI();
      }
    };

    worker.onerror = (err) => {
      this.solving = false;
      this.btnSolve.disabled = false;
      this.btnCancelSolve.style.display = 'none';
      this.solverBoxEl.className = 'solver-box ng';
      this.solverBoxEl.textContent = `ソルバーエラー: ${err.message}`;
      worker.terminate();
      this.solverWorker = null;
    };

    const req: SolverWorkerRequest = { id: reqId, level, mode, maxStates };
    worker.postMessage(req);
  }

  private cancelSolver(): void {
    if (this.solverWorker) {
      this.solverWorker.terminate();
      this.solverWorker = null;
    }
    if (this.solving) {
      this.solving = false;
      this.btnSolve.disabled = false;
      this.btnCancelSolve.style.display = 'none';
      this.solverBoxEl.className = 'solver-box warn';
      this.solverBoxEl.textContent = '探索を中断しました。';
    }
  }

  private renderSolverUI(): void {
    const res = this.lastSolveResult;
    if (!res) {
      this.solverBoxEl.className = 'solver-box';
      this.solverBoxEl.textContent =
        'ボタンを押すと現在のステージがクリア可能か自動で検証します。';
      this.solverMovesEl.style.display = 'none';
      this.playbackControlsEl.style.display = 'none';
      return;
    }

    const modeLabel = res.mode === 'fast' ? '高速 A*' : '最短 BFS';

    if (res.status === 'solved') {
      this.solverBoxEl.className = 'solver-box ok';
      this.solverBoxEl.innerHTML = `<strong>✅ クリア可能！（${modeLabel}）</strong><br>プッシュ回数：${res.pushCount} 回 ／ 総手数：${res.moves.length} 手<br>探索：${res.exploredStates.toLocaleString()} 状態 ／ 詰み枝刈り：${res.prunedDeadlocks.toLocaleString()} (${res.elapsedMs} ms)`;
      this.solverMovesEl.style.display = 'block';
      this.solverMovesEl.textContent = res.moves.map((m) => DIR_ARROWS[m]).join(' ');
      this.playbackControlsEl.style.display = 'flex';
      this.playbackIdx = 0;
    } else if (res.status === 'unsolvable') {
      this.solverBoxEl.className = 'solver-box ng';
      this.solverBoxEl.innerHTML = `<strong>❌ クリア不可（解なし）</strong><br>全 ${res.exploredStates.toLocaleString()} 状態を探索（詰み枝刈り：${res.prunedDeadlocks.toLocaleString()} / ${res.elapsedMs} ms）`;
      this.solverMovesEl.style.display = 'none';
      this.playbackControlsEl.style.display = 'none';
    } else {
      this.solverBoxEl.className = 'solver-box warn';
      this.solverBoxEl.innerHTML = `<strong>⚠️ 探索上限に到達（${modeLabel}）</strong><br>${res.exploredStates.toLocaleString()} 状態まで探索（詰み枝刈り：${res.prunedDeadlocks.toLocaleString()} / ${res.elapsedMs} ms）。探索上限をさらに上げるか、高速 A* モードをお試しください。`;
      this.solverMovesEl.style.display = 'none';
      this.playbackControlsEl.style.display = 'none';
    }
  }

  private resetPlayback(): void {
    this.stopPlayback();
    this.switchMode('play');
    this.playbackIdx = 0;
  }

  private stepPlayback(): void {
    if (!this.lastSolveResult || this.lastSolveResult.status !== 'solved') return;
    if (this.mode !== 'play') {
      this.switchMode('play');
      this.playbackIdx = 0;
    }
    if (this.playbackIdx >= this.lastSolveResult.moves.length) {
      this.stopPlayback();
      return;
    }
    const dir = this.lastSolveResult.moves[this.playbackIdx++];
    this.doPlayMove(dir);
  }

  private toggleAutoPlayback(): void {
    if (!this.lastSolveResult || this.lastSolveResult.status !== 'solved') return;
    if (this.playbackTimer !== null) {
      this.stopPlayback();
      return;
    }
    if (this.mode !== 'play' || this.playbackIdx >= this.lastSolveResult.moves.length) {
      this.switchMode('play');
      this.playbackIdx = 0;
    }
    this.btnPlayAuto.textContent = '⏸ 一時停止';
    this.playbackTimer = window.setInterval(() => {
      if (!this.lastSolveResult || this.playbackIdx >= this.lastSolveResult.moves.length) {
        this.stopPlayback();
        return;
      }
      this.stepPlayback();
    }, 190);
  }

  private startRenderLoop(): void {
    let lastTs = performance.now();
    const tick = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      updateRenderAnim(this.anim, dt);

      const wrap = this.canvas.parentElement;
      if (wrap) {
        const dpr = window.devicePixelRatio || 1;
        const cssW = wrap.clientWidth - 16;
        const cssH = wrap.clientHeight - 16;
        if (cssW > 0 && cssH > 0) {
          const targetW = Math.round(cssW * dpr);
          const targetH = Math.round(cssH * dpr);
          if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.canvas.width = targetW;
            this.canvas.height = targetH;
          }
          const ctx = this.canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            this.lastMetrics = renderGameState(
              ctx,
              this.getCurrentRenderState(),
              cssW,
              cssH,
              {
                anim: this.mode === 'play' ? this.anim : undefined,
                showGrid: this.mode === 'edit',
                highlightCell: this.mode === 'edit' ? this.hoverCell : null,
                padding: 10,
              },
            );
            ctx.restore();
          }
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

const root = document.getElementById('editor-app');
if (root) {
  new StageEditorApp(root);
}
