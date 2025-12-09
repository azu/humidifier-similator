import './style.css';
import { FluidSimulator } from './FluidSimulator';

type Point = { x: number; y: number };
type Room = { x: number; y: number; width: number; height: number };
type Wall = { x: number; y: number; width: number; height: number };
type DeviceType = 'aircon' | 'humidifier';
type Direction = 'up' | 'down' | 'left' | 'right';
type Device = {
  id: string;
  type: DeviceType;
  x: number;
  y: number;
  capacity?: number; // 加湿能力 (mL/h) - 加湿器用
  windStrength?: number; // 風量 - エアコン用
  direction: Direction; // 方向
};

class Simulator {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rooms: Room[] = [];
  private walls: Wall[] = [];
  private devices: Device[] = [];
  private mode: 'room' | 'wall' | 'aircon' | 'humidifier' | 'none' = 'none';
  private isDrawing = false;
  private startPoint: Point | null = null;
  private currentRoom: Room | null = null;
  private currentWall: Wall | null = null;
  private draggingDevice: Device | null = null;
  private dragOffset: Point = { x: 0, y: 0 };
  private selectedDevice: Device | null = null;
  private isSimulating = false;
  private fluidSimulator: FluidSimulator | null = null;
  private backgroundImage: HTMLImageElement | null = null;
  private backgroundOpacity = 0.5;

  constructor() {
    this.canvas = document.getElementById('canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;

    this.setupCanvas();
    this.setupEventListeners();
    this.updateHelpHighlight(); // 初期状態のハイライト
    this.animate();
  }

  private setupCanvas() {
    const resize = () => {
      const controls = document.querySelector('.controls') as HTMLElement;
      this.canvas.width = window.innerWidth - controls.offsetWidth;
      this.canvas.height = window.innerHeight;

      // FluidSimulatorを再初期化
      this.fluidSimulator = new FluidSimulator(
        this.canvas.width,
        this.canvas.height,
        10,
        {
          dt: 0.1,
          diffusion: 0.00001,
          viscosity: 0.00001,
          iterations: 4
        }
      );

      this.draw();
    };

    window.addEventListener('resize', resize);
    resize();
  }

  private setupEventListeners() {
    // ボタンイベント
    document.getElementById('addRoom')!.addEventListener('click', () => {
      this.mode = 'room';
      this.canvas.style.cursor = 'crosshair';
      this.updateHelpHighlight();
    });

    document.getElementById('addWall')!.addEventListener('click', () => {
      this.mode = 'wall';
      this.canvas.style.cursor = 'crosshair';
      this.updateHelpHighlight();
    });

    document.getElementById('addAircon')!.addEventListener('click', () => {
      this.mode = 'aircon';
      this.canvas.style.cursor = 'cell';
      this.updateHelpHighlight();
    });

    document.getElementById('addHumidifier')!.addEventListener('click', () => {
      this.mode = 'humidifier';
      this.canvas.style.cursor = 'cell';
      this.updateHelpHighlight();
    });

    document.getElementById('rotateDevice')!.addEventListener('click', () => {
      if (this.selectedDevice) {
        this.rotateDevice(this.selectedDevice);
      }
    });

    document.getElementById('clear')!.addEventListener('click', () => {
      this.rooms = [];
      this.walls = [];
      this.devices = [];
      this.selectedDevice = null;
      if (this.fluidSimulator) {
        this.fluidSimulator.reset();
      }
      this.draw();
    });

    document.getElementById('simulate')!.addEventListener('click', () => {
      this.isSimulating = !this.isSimulating;
      const btn = document.getElementById('simulate')!;
      btn.textContent = this.isSimulating ? 'シミュレーション停止' : 'シミュレーション開始';
    });

    // 背景画像アップロード
    document.getElementById('backgroundImage')!.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const img = new Image();
          img.onload = () => {
            this.backgroundImage = img;
          };
          img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
      }
    });

    // 背景画像の透明度
    document.getElementById('backgroundOpacity')!.addEventListener('input', (e) => {
      const value = parseInt((e.target as HTMLInputElement).value);
      this.backgroundOpacity = value / 100;
      document.getElementById('opacityValue')!.textContent = `${value}%`;
    });

    // 加湿器の性能変更
    document.getElementById('humidityCapacity')!.addEventListener('change', (e) => {
      const value = parseInt((e.target as HTMLSelectElement).value);
      // 選択中の加湿器があれば、その設定を更新
      if (this.selectedDevice && this.selectedDevice.type === 'humidifier') {
        this.selectedDevice.capacity = value;
      }
    });

    // エアコンの風量変更
    document.getElementById('windStrength')!.addEventListener('change', (e) => {
      const value = parseInt((e.target as HTMLSelectElement).value);
      // 選択中のエアコンがあれば、その設定を更新
      if (this.selectedDevice && this.selectedDevice.type === 'aircon') {
        this.selectedDevice.windStrength = value;
      }
    });

    // マウスイベント
    this.canvas.addEventListener('mousedown', this.handleMouseDown.bind(this));
    this.canvas.addEventListener('mousemove', this.handleMouseMove.bind(this));
    this.canvas.addEventListener('mouseup', this.handleMouseUp.bind(this));
    this.canvas.addEventListener('contextmenu', this.handleRightClick.bind(this));
  }

  private handleMouseDown(e: MouseEvent) {
    const point = this.getMousePos(e);

    // 機器の選択またはドラッグ開始
    const device = this.getDeviceAt(point);
    if (device && this.mode === 'none') {
      // シフトキーなしでクリック: ドラッグ開始
      if (!e.shiftKey) {
        this.draggingDevice = device;
        this.dragOffset = {
          x: point.x - device.x,
          y: point.y - device.y
        };
      }
      // 選択
      this.selectedDevice = device;
      this.updateDeviceSettings();
      return;
    }

    // 選択解除
    if (this.mode === 'none') {
      this.selectedDevice = null;
      this.updateDeviceSettings();
    }

    // 部屋の描画開始
    if (this.mode === 'room') {
      this.isDrawing = true;
      this.startPoint = point;
      this.currentRoom = { x: point.x, y: point.y, width: 0, height: 0 };
    }

    // 壁の描画開始
    if (this.mode === 'wall') {
      this.isDrawing = true;
      this.startPoint = point;
      this.currentWall = { x: point.x, y: point.y, width: 0, height: 0 };
    }

    // 機器の配置
    if (this.mode === 'aircon' || this.mode === 'humidifier') {
      const capacity = parseInt((document.getElementById('humidityCapacity') as HTMLSelectElement).value);
      const windStrength = parseInt((document.getElementById('windStrength') as HTMLSelectElement).value);
      const newDevice: Device = {
        id: Date.now().toString(),
        type: this.mode,
        x: point.x,
        y: point.y,
        capacity: this.mode === 'humidifier' ? capacity : undefined,
        windStrength: this.mode === 'aircon' ? windStrength : undefined,
        direction: 'down' // デフォルト方向
      };
      this.devices.push(newDevice);

      // 追加した機器を選択状態にする
      this.selectedDevice = newDevice;

      this.mode = 'none';
      this.canvas.style.cursor = 'default';
      this.updateHelpHighlight();
      this.updateDeviceSettings();
    }
  }

  private updateHelpHighlight() {
    // すべてのハイライトをクリア
    document.querySelectorAll('.info li').forEach(li => li.classList.remove('highlight'));

    // すべてのボタンのアクティブ状態をクリア
    document.querySelectorAll('.control-panel button').forEach(btn => btn.classList.remove('active'));

    // モードに応じてハイライトとボタンをアクティブ化
    if (this.mode === 'room') {
      document.getElementById('help-room')?.classList.add('highlight');
      document.getElementById('addRoom')?.classList.add('active');
    } else if (this.mode === 'wall') {
      document.getElementById('help-wall')?.classList.add('highlight');
      document.getElementById('addWall')?.classList.add('active');
    } else if (this.mode === 'aircon') {
      document.getElementById('help-device')?.classList.add('highlight');
      document.getElementById('addAircon')?.classList.add('active');
    } else if (this.mode === 'humidifier') {
      document.getElementById('help-device')?.classList.add('highlight');
      document.getElementById('addHumidifier')?.classList.add('active');
    } else {
      document.getElementById('help-select')?.classList.add('highlight');
      document.getElementById('help-move')?.classList.add('highlight');
      document.getElementById('help-delete')?.classList.add('highlight');
    }
  }

  private handleMouseMove(e: MouseEvent) {
    const point = this.getMousePos(e);

    // 機器のドラッグ中
    if (this.draggingDevice) {
      this.draggingDevice.x = point.x - this.dragOffset.x;
      this.draggingDevice.y = point.y - this.dragOffset.y;
      return;
    }

    // 部屋の描画中
    if (this.isDrawing && this.startPoint && this.currentRoom) {
      this.currentRoom.width = point.x - this.startPoint.x;
      this.currentRoom.height = point.y - this.startPoint.y;
    }

    // 壁の描画中
    if (this.isDrawing && this.startPoint && this.currentWall) {
      this.currentWall.width = point.x - this.startPoint.x;
      this.currentWall.height = point.y - this.startPoint.y;
    }
  }

  private handleMouseUp(_e: MouseEvent) {
    // 機器のドラッグ終了
    if (this.draggingDevice) {
      this.draggingDevice = null;
      return;
    }

    // 部屋の描画終了
    if (this.isDrawing && this.currentRoom) {
      // 正規化（負の幅/高さを処理）
      let { x, y, width, height } = this.currentRoom;
      if (width < 0) {
        x += width;
        width = -width;
      }
      if (height < 0) {
        y += height;
        height = -height;
      }

      if (width > 10 && height > 10) {
        this.rooms.push({ x, y, width, height });
      }

      this.isDrawing = false;
      this.startPoint = null;
      this.currentRoom = null;
      this.mode = 'none';
      this.canvas.style.cursor = 'default';
      this.updateHelpHighlight();
    }

    // 壁の描画終了
    if (this.isDrawing && this.currentWall) {
      // 正規化（負の幅/高さを処理）
      let { x, y, width, height } = this.currentWall;
      if (width < 0) {
        x += width;
        width = -width;
      }
      if (height < 0) {
        y += height;
        height = -height;
      }

      if (width > 5 && height > 5) {
        this.walls.push({ x, y, width, height });
      }

      this.isDrawing = false;
      this.startPoint = null;
      this.currentWall = null;
      this.mode = 'none';
      this.canvas.style.cursor = 'default';
      this.updateHelpHighlight();
    }
  }

  private handleRightClick(e: MouseEvent) {
    e.preventDefault();
    const point = this.getMousePos(e);
    const device = this.getDeviceAt(point);

    if (device) {
      this.devices = this.devices.filter(d => d.id !== device.id);
    }
  }

  private getMousePos(e: MouseEvent): Point {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  private getDeviceAt(point: Point): Device | null {
    for (const device of this.devices) {
      const size = device.type === 'aircon' ? 40 : 30;
      if (
        point.x >= device.x - size / 2 &&
        point.x <= device.x + size / 2 &&
        point.y >= device.y - size / 2 &&
        point.y <= device.y + size / 2
      ) {
        return device;
      }
    }
    return null;
  }

  private rotateDevice(device: Device) {
    const directions: Direction[] = ['up', 'right', 'down', 'left'];
    const currentIndex = directions.indexOf(device.direction);
    device.direction = directions[(currentIndex + 1) % 4];
  }

  private updateDeviceSettings() {
    const titleEl = document.getElementById('deviceSettingsTitle')!;
    const humidifierSettingsEl = document.getElementById('humidifierSettings')!;
    const airconSettingsEl = document.getElementById('airconSettings')!;
    const capacityEl = document.getElementById('humidityCapacity') as HTMLSelectElement;
    const windStrengthEl = document.getElementById('windStrength') as HTMLSelectElement;
    const noteEl = document.getElementById('deviceSettingsNote')!;

    if (this.selectedDevice) {
      if (this.selectedDevice.type === 'humidifier') {
        // 選択中の加湿器の設定を表示
        titleEl.textContent = '選択中の加湿器設定';
        humidifierSettingsEl.style.display = 'block';
        airconSettingsEl.style.display = 'none';
        capacityEl.value = (this.selectedDevice.capacity || 500).toString();
        noteEl.textContent = '※設定を変更すると、選択中の加湿器に反映されます';
      } else if (this.selectedDevice.type === 'aircon') {
        // 選択中のエアコンの設定を表示
        titleEl.textContent = '選択中のエアコン設定';
        humidifierSettingsEl.style.display = 'none';
        airconSettingsEl.style.display = 'block';
        windStrengthEl.value = (this.selectedDevice.windStrength || 3).toString();
        noteEl.textContent = '※設定を変更すると、選択中のエアコンに反映されます';
      }
    } else {
      // 新規機器の設定
      titleEl.textContent = '新規機器設定';
      humidifierSettingsEl.style.display = 'block';
      airconSettingsEl.style.display = 'block';
      noteEl.textContent = '※機器を選択すると、個別に設定を変更できます';
    }
  }

  private draw() {
    // 背景
    this.ctx.fillStyle = '#f8f8f8';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // 背景画像（アスペクト比を維持）
    if (this.backgroundImage) {
      this.ctx.save();
      this.ctx.globalAlpha = this.backgroundOpacity;

      // アスペクト比を計算
      const imgAspect = this.backgroundImage.width / this.backgroundImage.height;
      const canvasAspect = this.canvas.width / this.canvas.height;

      let drawWidth, drawHeight, offsetX, offsetY;

      if (imgAspect > canvasAspect) {
        // 画像が横長 - 幅を基準に
        drawWidth = this.canvas.width;
        drawHeight = this.canvas.width / imgAspect;
        offsetX = 0;
        offsetY = (this.canvas.height - drawHeight) / 2;
      } else {
        // 画像が縦長 - 高さを基準に
        drawHeight = this.canvas.height;
        drawWidth = this.canvas.height * imgAspect;
        offsetX = (this.canvas.width - drawWidth) / 2;
        offsetY = 0;
      }

      this.ctx.drawImage(
        this.backgroundImage,
        offsetX,
        offsetY,
        drawWidth,
        drawHeight
      );
      this.ctx.restore();
    }

    // グリッド
    this.drawGrid();

    // 流体の可視化
    if (this.isSimulating && this.fluidSimulator) {
      this.drawFluidField();
    }

    // 部屋
    this.ctx.strokeStyle = '#333';
    this.ctx.lineWidth = 2;
    for (const room of this.rooms) {
      this.ctx.strokeRect(room.x, room.y, room.width, room.height);
      this.ctx.fillStyle = 'rgba(200, 200, 200, 0.1)';
      this.ctx.fillRect(room.x, room.y, room.width, room.height);
    }

    // 描画中の部屋
    if (this.currentRoom) {
      this.ctx.strokeStyle = '#007bff';
      this.ctx.strokeRect(
        this.currentRoom.x,
        this.currentRoom.y,
        this.currentRoom.width,
        this.currentRoom.height
      );
    }

    // 壁
    this.ctx.strokeStyle = '#666';
    this.ctx.lineWidth = 2;
    for (const wall of this.walls) {
      this.ctx.fillStyle = 'rgba(100, 100, 100, 0.8)';
      this.ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
      this.ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
    }

    // 描画中の壁
    if (this.currentWall) {
      this.ctx.strokeStyle = '#ff6b6b';
      this.ctx.fillStyle = 'rgba(255, 107, 107, 0.3)';
      this.ctx.fillRect(
        this.currentWall.x,
        this.currentWall.y,
        this.currentWall.width,
        this.currentWall.height
      );
      this.ctx.strokeRect(
        this.currentWall.x,
        this.currentWall.y,
        this.currentWall.width,
        this.currentWall.height
      );
    }

    // 機器
    for (const device of this.devices) {
      const isSelected = device === this.selectedDevice;
      if (device.type === 'aircon') {
        this.drawAircon(device.x, device.y, device.direction, isSelected);
      } else {
        this.drawHumidifier(device.x, device.y, device.capacity || 500, device.direction, isSelected);
      }
    }
  }

  private drawFluidField() {
    if (!this.fluidSimulator) return;

    const densityField = this.fluidSimulator.getDensityField();
    const velocityField = this.fluidSimulator.getVelocityField();
    const { width, height, gridSize } = this.fluidSimulator.getGridDimensions();

    // 密度フィールドをヒートマップで表示
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const idx = i + j * width;
        const density = densityField[idx];

        if (density > 0.001) {
          const alpha = Math.min(density * 50, 0.8);
          // 青系の色で湿度を表現
          this.ctx.fillStyle = `rgba(100, 150, 255, ${alpha})`;
          this.ctx.fillRect(i * gridSize, j * gridSize, gridSize, gridSize);
        }
      }
    }

    // 速度場を矢印で表示（サンプリング）
    const sampleRate = 3; // 3グリッドごとに矢印を描画
    for (let j = 0; j < height; j += sampleRate) {
      for (let i = 0; i < width; i += sampleRate) {
        const idx = i + j * width;
        const vx = velocityField.u[idx];
        const vy = velocityField.v[idx];
        const magnitude = Math.sqrt(vx * vx + vy * vy);

        if (magnitude > 0.1) {
          const x = (i + 0.5) * gridSize;
          const y = (j + 0.5) * gridSize;
          const scale = 5;

          // 矢印を描画
          this.ctx.strokeStyle = `rgba(50, 50, 50, 0.6)`;
          this.ctx.lineWidth = 1;
          this.ctx.beginPath();
          this.ctx.moveTo(x, y);
          this.ctx.lineTo(x + vx * scale, y + vy * scale);
          this.ctx.stroke();

          // 矢印の先端
          const angle = Math.atan2(vy, vx);
          const arrowSize = 3;
          this.ctx.beginPath();
          this.ctx.moveTo(x + vx * scale, y + vy * scale);
          this.ctx.lineTo(
            x + vx * scale - arrowSize * Math.cos(angle - Math.PI / 6),
            y + vy * scale - arrowSize * Math.sin(angle - Math.PI / 6)
          );
          this.ctx.moveTo(x + vx * scale, y + vy * scale);
          this.ctx.lineTo(
            x + vx * scale - arrowSize * Math.cos(angle + Math.PI / 6),
            y + vy * scale - arrowSize * Math.sin(angle + Math.PI / 6)
          );
          this.ctx.stroke();
        }
      }
    }
  }

  private drawGrid() {
    const gridSize = 50;
    this.ctx.strokeStyle = '#ddd';
    this.ctx.lineWidth = 0.5;

    for (let x = 0; x < this.canvas.width; x += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, this.canvas.height);
      this.ctx.stroke();
    }

    for (let y = 0; y < this.canvas.height; y += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(this.canvas.width, y);
      this.ctx.stroke();
    }
  }

  private drawAircon(x: number, y: number, direction: Direction, isSelected: boolean) {
    const size = 40;

    // 本体
    this.ctx.fillStyle = '#4a90e2';
    this.ctx.fillRect(x - size / 2, y - size / 2, size, size);

    // 枠（選択時は太く）
    this.ctx.strokeStyle = isSelected ? '#ff6b6b' : '#2e5c8a';
    this.ctx.lineWidth = isSelected ? 4 : 2;
    this.ctx.strokeRect(x - size / 2, y - size / 2, size, size);

    // ラベル
    this.ctx.fillStyle = 'white';
    this.ctx.font = '12px sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('AC', x, y);

    // 方向矢印
    this.drawDirectionArrow(x, y, direction, size);
  }

  private drawHumidifier(x: number, y: number, capacity: number, direction: Direction, isSelected: boolean) {
    const size = 30;

    // 本体（円形）
    this.ctx.fillStyle = '#50c878';
    this.ctx.beginPath();
    this.ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    this.ctx.fill();

    // 枠（選択時は太く）
    this.ctx.strokeStyle = isSelected ? '#ff6b6b' : '#2d7a4d';
    this.ctx.lineWidth = isSelected ? 4 : 2;
    this.ctx.stroke();

    // ラベル
    this.ctx.fillStyle = 'white';
    this.ctx.font = '10px sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('H', x, y - 3);
    this.ctx.font = '8px sans-serif';
    this.ctx.fillText(`${capacity}`, x, y + 6);

    // 方向矢印
    this.drawDirectionArrow(x, y, direction, size);
  }

  private drawDirectionArrow(x: number, y: number, direction: Direction, size: number) {
    const offset = size / 2 + 8;
    let dx = 0, dy = 0;

    switch (direction) {
      case 'up':
        dy = -offset;
        break;
      case 'down':
        dy = offset;
        break;
      case 'left':
        dx = -offset;
        break;
      case 'right':
        dx = offset;
        break;
    }

    this.ctx.fillStyle = '#333';
    this.ctx.beginPath();
    this.ctx.moveTo(x + dx, y + dy);

    const arrowSize = 6;
    if (direction === 'up' || direction === 'down') {
      const sign = direction === 'up' ? 1 : -1;
      this.ctx.lineTo(x + dx - arrowSize, y + dy + sign * arrowSize);
      this.ctx.lineTo(x + dx + arrowSize, y + dy + sign * arrowSize);
    } else {
      const sign = direction === 'left' ? 1 : -1;
      this.ctx.lineTo(x + dx + sign * arrowSize, y + dy - arrowSize);
      this.ctx.lineTo(x + dx + sign * arrowSize, y + dy + arrowSize);
    }

    this.ctx.closePath();
    this.ctx.fill();
  }

  private animate() {
    if (this.isSimulating && this.fluidSimulator) {
      // デバイスから速度と密度を追加
      for (const device of this.devices) {
        if (device.type === 'humidifier') {
          // 加湿器: 方向に応じて水蒸気を放出
          const capacity = device.capacity || 500;
          const densityAmount = capacity / 10000;

          // 方向に応じたオフセット
          const directionMap = {
            up: { dx: 0, dy: -1 },
            down: { dx: 0, dy: 1 },
            left: { dx: -1, dy: 0 },
            right: { dx: 1, dy: 0 }
          };
          const mainDir = directionMap[device.direction];

          // メイン方向
          this.fluidSimulator.addDensity(
            device.x + mainDir.dx * 20,
            device.y + mainDir.dy * 20,
            densityAmount
          );
          this.fluidSimulator.addVelocity(
            device.x + mainDir.dx * 20,
            device.y + mainDir.dy * 20,
            mainDir.dx * 2,
            mainDir.dy * 2
          );

          // 周辺方向（8方向）
          const spreadDirections = [
            { dx: 0, dy: -1 }, { dx: 1, dy: -1 }, { dx: 1, dy: 0 }, { dx: 1, dy: 1 },
            { dx: 0, dy: 1 }, { dx: -1, dy: 1 }, { dx: -1, dy: 0 }, { dx: -1, dy: -1 }
          ];

          for (const dir of spreadDirections) {
            const offset = 15;
            this.fluidSimulator.addDensity(
              device.x + dir.dx * offset,
              device.y + dir.dy * offset,
              densityAmount * 0.3
            );
            this.fluidSimulator.addVelocity(
              device.x + dir.dx * offset,
              device.y + dir.dy * offset,
              dir.dx * 1,
              dir.dy * 1
            );
          }
        } else if (device.type === 'aircon') {
          // エアコン: 方向に応じて風を送る
          const windStrength = device.windStrength || 3;
          const directionMap = {
            up: { dx: 0, dy: -1, offsetY: -25 },
            down: { dx: 0, dy: 1, offsetY: 25 },
            left: { dx: -1, dy: 0, offsetX: -25 },
            right: { dx: 1, dy: 0, offsetX: 25 }
          };
          const dir = directionMap[device.direction];

          for (let i = 0; i < 3; i++) {
            const offsetX = dir.offsetX !== undefined ? dir.offsetX : (i - 1) * 15;
            const offsetY = dir.offsetY !== undefined ? dir.offsetY : (i - 1) * 15;
            this.fluidSimulator.addVelocity(
              device.x + (dir.offsetX !== undefined ? offsetX : offsetX),
              device.y + (dir.offsetY !== undefined ? offsetY : offsetY),
              dir.dx * windStrength,
              dir.dy * windStrength
            );
          }
        }
      }

      // シミュレーションステップを実行
      this.fluidSimulator.step();

      // 壁と部屋の枠の位置の速度と密度を0にする（障害物として扱う）
      const { u, v } = this.fluidSimulator.getVelocityField();
      const density = this.fluidSimulator.getDensityField();
      const { width, height, gridSize } = this.fluidSimulator.getGridDimensions();

      // 壁ブロック
      for (const wall of this.walls) {
        const startX = Math.floor(wall.x / gridSize);
        const startY = Math.floor(wall.y / gridSize);
        const endX = Math.floor((wall.x + wall.width) / gridSize);
        const endY = Math.floor((wall.y + wall.height) / gridSize);

        for (let j = startY; j <= endY && j < height; j++) {
          for (let i = startX; i <= endX && i < width; i++) {
            const idx = i + j * width;
            u[idx] = 0;
            v[idx] = 0;
            density[idx] = 0;
          }
        }
      }

      // 部屋の枠（境界線）
      const wallThickness = Math.ceil(3 / gridSize); // 3ピクセル相当の厚さ
      for (const room of this.rooms) {
        const startX = Math.floor(room.x / gridSize);
        const startY = Math.floor(room.y / gridSize);
        const endX = Math.floor((room.x + room.width) / gridSize);
        const endY = Math.floor((room.y + room.height) / gridSize);

        // 上辺
        for (let j = startY; j < Math.min(startY + wallThickness, height); j++) {
          for (let i = startX; i <= endX && i < width; i++) {
            const idx = i + j * width;
            u[idx] = 0;
            v[idx] = 0;
            density[idx] = 0;
          }
        }

        // 下辺
        for (let j = Math.max(endY - wallThickness + 1, 0); j <= endY && j < height; j++) {
          for (let i = startX; i <= endX && i < width; i++) {
            const idx = i + j * width;
            u[idx] = 0;
            v[idx] = 0;
            density[idx] = 0;
          }
        }

        // 左辺
        for (let i = startX; i < Math.min(startX + wallThickness, width); i++) {
          for (let j = startY; j <= endY && j < height; j++) {
            const idx = i + j * width;
            u[idx] = 0;
            v[idx] = 0;
            density[idx] = 0;
          }
        }

        // 右辺
        for (let i = Math.max(endX - wallThickness + 1, 0); i <= endX && i < width; i++) {
          for (let j = startY; j <= endY && j < height; j++) {
            const idx = i + j * width;
            u[idx] = 0;
            v[idx] = 0;
            density[idx] = 0;
          }
        }
      }
    }

    this.draw();
    requestAnimationFrame(() => this.animate());
  }
}

new Simulator();
