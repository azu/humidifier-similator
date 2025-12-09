/**
 * Stable Fluidsアルゴリズムによる2D流体シミュレーション
 * Jos Stam, "Stable Fluids" (SIGGRAPH 1999) ベース
 */
export class FluidSimulator {
  private width: number;
  private height: number;
  private gridSize: number;
  private dt: number; // タイムステップ
  private diffusion: number; // 拡散係数
  private viscosity: number; // 粘性係数
  private iterations: number; // ソルバーの反復回数

  // 速度場（各セルのx, y方向の速度）
  private u: Float32Array; // x方向速度
  private v: Float32Array; // y方向速度
  private u_prev: Float32Array;
  private v_prev: Float32Array;

  // 密度場（湿度を表現）
  private density: Float32Array;
  private density_prev: Float32Array;

  constructor(
    width: number,
    height: number,
    gridSize: number = 10,
    options: {
      dt?: number;
      diffusion?: number;
      viscosity?: number;
      iterations?: number;
    } = {}
  ) {
    this.width = Math.floor(width / gridSize);
    this.height = Math.floor(height / gridSize);
    this.gridSize = gridSize;
    this.dt = options.dt ?? 0.1;
    this.diffusion = options.diffusion ?? 0.0001;
    this.viscosity = options.viscosity ?? 0.0001;
    this.iterations = options.iterations ?? 4;

    const size = this.width * this.height;
    this.u = new Float32Array(size);
    this.v = new Float32Array(size);
    this.u_prev = new Float32Array(size);
    this.v_prev = new Float32Array(size);
    this.density = new Float32Array(size);
    this.density_prev = new Float32Array(size);
  }

  /**
   * グリッド座標からインデックスを取得
   */
  private index(x: number, y: number): number {
    x = Math.max(0, Math.min(this.width - 1, x));
    y = Math.max(0, Math.min(this.height - 1, y));
    return x + y * this.width;
  }

  /**
   * ピクセル座標をグリッド座標に変換
   */
  public toGrid(x: number, y: number): { x: number; y: number } {
    return {
      x: Math.floor(x / this.gridSize),
      y: Math.floor(y / this.gridSize)
    };
  }

  /**
   * 速度を追加
   */
  public addVelocity(x: number, y: number, vx: number, vy: number) {
    const grid = this.toGrid(x, y);
    const idx = this.index(grid.x, grid.y);
    this.u[idx] += vx;
    this.v[idx] += vy;
  }

  /**
   * 密度（湿度）を追加
   */
  public addDensity(x: number, y: number, amount: number) {
    const grid = this.toGrid(x, y);
    const idx = this.index(grid.x, grid.y);
    this.density[idx] += amount;
  }

  /**
   * シミュレーションを1ステップ進める
   */
  public step() {
    // 速度場のステップ
    this.diffuse(1, this.u_prev, this.u, this.viscosity);
    this.diffuse(2, this.v_prev, this.v, this.viscosity);

    this.project(this.u_prev, this.v_prev, this.u, this.v);

    this.advect(1, this.u, this.u_prev, this.u_prev, this.v_prev);
    this.advect(2, this.v, this.v_prev, this.u_prev, this.v_prev);

    this.project(this.u, this.v, this.u_prev, this.v_prev);

    // 密度場のステップ
    this.diffuse(0, this.density_prev, this.density, this.diffusion);
    this.advect(0, this.density, this.density_prev, this.u, this.v);

    // 減衰（湿気が徐々に減少）
    for (let i = 0; i < this.density.length; i++) {
      this.density[i] *= 0.995;
    }
  }

  /**
   * 拡散処理（implicit method）
   */
  private diffuse(b: number, x: Float32Array, x0: Float32Array, diff: number) {
    const a = this.dt * diff * (this.width - 2) * (this.height - 2);
    this.linearSolve(b, x, x0, a, 1 + 6 * a);
  }

  /**
   * 線形システムの求解（Gauss-Seidel法）
   */
  private linearSolve(
    b: number,
    x: Float32Array,
    x0: Float32Array,
    a: number,
    c: number
  ) {
    const cRecip = 1.0 / c;

    for (let iter = 0; iter < this.iterations; iter++) {
      for (let j = 1; j < this.height - 1; j++) {
        for (let i = 1; i < this.width - 1; i++) {
          const idx = this.index(i, j);
          x[idx] =
            (x0[idx] +
              a *
                (x[this.index(i + 1, j)] +
                  x[this.index(i - 1, j)] +
                  x[this.index(i, j + 1)] +
                  x[this.index(i, j - 1)] +
                  x[this.index(i + 1, j + 1)] +
                  x[this.index(i - 1, j - 1)])) *
            cRecip;
        }
      }
      this.setBoundary(b, x);
    }
  }

  /**
   * 移流処理（semi-Lagrangian法）
   */
  private advect(
    b: number,
    d: Float32Array,
    d0: Float32Array,
    velocX: Float32Array,
    velocY: Float32Array
  ) {
    const dt0 = this.dt * (this.width - 2);

    for (let j = 1; j < this.height - 1; j++) {
      for (let i = 1; i < this.width - 1; i++) {
        let x = i - dt0 * velocX[this.index(i, j)];
        let y = j - dt0 * velocY[this.index(i, j)];

        // 境界チェック
        if (x < 0.5) x = 0.5;
        if (x > this.width - 1.5) x = this.width - 1.5;
        let i0 = Math.floor(x);
        let i1 = i0 + 1;

        if (y < 0.5) y = 0.5;
        if (y > this.height - 1.5) y = this.height - 1.5;
        let j0 = Math.floor(y);
        let j1 = j0 + 1;

        const s1 = x - i0;
        const s0 = 1 - s1;
        const t1 = y - j0;
        const t0 = 1 - t1;

        const idx = this.index(i, j);
        d[idx] =
          s0 *
            (t0 * d0[this.index(i0, j0)] + t1 * d0[this.index(i0, j1)]) +
          s1 *
            (t0 * d0[this.index(i1, j0)] + t1 * d0[this.index(i1, j1)]);
      }
    }
    this.setBoundary(b, d);
  }

  /**
   * 速度場を非圧縮にする（Helmholtz-Hodge分解）
   */
  private project(
    velocX: Float32Array,
    velocY: Float32Array,
    p: Float32Array,
    div: Float32Array
  ) {
    for (let j = 1; j < this.height - 1; j++) {
      for (let i = 1; i < this.width - 1; i++) {
        const idx = this.index(i, j);
        div[idx] =
          (-0.5 *
            (velocX[this.index(i + 1, j)] -
              velocX[this.index(i - 1, j)] +
              velocY[this.index(i, j + 1)] -
              velocY[this.index(i, j - 1)])) /
          this.width;
        p[idx] = 0;
      }
    }

    this.setBoundary(0, div);
    this.setBoundary(0, p);
    this.linearSolve(0, p, div, 1, 6);

    for (let j = 1; j < this.height - 1; j++) {
      for (let i = 1; i < this.width - 1; i++) {
        const idx = this.index(i, j);
        velocX[idx] -=
          0.5 * (p[this.index(i + 1, j)] - p[this.index(i - 1, j)]) * this.width;
        velocY[idx] -=
          0.5 * (p[this.index(i, j + 1)] - p[this.index(i, j - 1)]) * this.height;
      }
    }

    this.setBoundary(1, velocX);
    this.setBoundary(2, velocY);
  }

  /**
   * 境界条件の設定
   */
  private setBoundary(b: number, x: Float32Array) {
    // 左右の境界
    for (let i = 1; i < this.height - 1; i++) {
      x[this.index(0, i)] = b === 1 ? -x[this.index(1, i)] : x[this.index(1, i)];
      x[this.index(this.width - 1, i)] =
        b === 1
          ? -x[this.index(this.width - 2, i)]
          : x[this.index(this.width - 2, i)];
    }

    // 上下の境界
    for (let i = 1; i < this.width - 1; i++) {
      x[this.index(i, 0)] = b === 2 ? -x[this.index(i, 1)] : x[this.index(i, 1)];
      x[this.index(i, this.height - 1)] =
        b === 2
          ? -x[this.index(i, this.height - 2)]
          : x[this.index(i, this.height - 2)];
    }

    // 角
    x[this.index(0, 0)] = 0.5 * (x[this.index(1, 0)] + x[this.index(0, 1)]);
    x[this.index(0, this.height - 1)] =
      0.5 * (x[this.index(1, this.height - 1)] + x[this.index(0, this.height - 2)]);
    x[this.index(this.width - 1, 0)] =
      0.5 * (x[this.index(this.width - 2, 0)] + x[this.index(this.width - 1, 1)]);
    x[this.index(this.width - 1, this.height - 1)] =
      0.5 *
      (x[this.index(this.width - 2, this.height - 1)] +
        x[this.index(this.width - 1, this.height - 2)]);
  }

  /**
   * 指定位置の密度を取得
   */
  public getDensity(x: number, y: number): number {
    const grid = this.toGrid(x, y);
    return this.density[this.index(grid.x, grid.y)];
  }

  /**
   * 全密度フィールドを取得
   */
  public getDensityField(): Float32Array {
    return this.density;
  }

  /**
   * 速度場を取得
   */
  public getVelocityField(): { u: Float32Array; v: Float32Array } {
    return { u: this.u, v: this.v };
  }

  /**
   * グリッドサイズを取得
   */
  public getGridDimensions(): { width: number; height: number; gridSize: number } {
    return {
      width: this.width,
      height: this.height,
      gridSize: this.gridSize
    };
  }

  /**
   * シミュレーションをリセット
   */
  public reset() {
    this.u.fill(0);
    this.v.fill(0);
    this.u_prev.fill(0);
    this.v_prev.fill(0);
    this.density.fill(0);
    this.density_prev.fill(0);
  }
}
