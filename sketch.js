let video;
let handPose;
let predictions = [];
let pg; 

let palette = ['#001366', '#0c5135', '#a37b4a', '#ffff53', '#4face9', '#eb3323'];
let currentBrushColor = '#001366';
let isEraser = false; 

let brushSize = 12; 
let brushOpacity = 255; 
let gridSplit = 1; 
let lastGridSplit = 1; 

let drawHistory = [];
let currentStrokeId = 0;
let wasDrawingLastFrame = false;

let weaveModes = ['All', 'Odd Rows', 'Even Rows', 'Odd Cols', 'Even Cols'];
let currentWeaveIndex = 0;

function setup() {
  createCanvas(windowWidth, windowHeight);
  
  video = createCapture(VIDEO);
  video.size(640, 480); 
  video.hide();
  handPose = ml5.handPose(video, modelLoaded);

  pg = createGraphics(1000, 1000);
  pg.clear();
  
  // חיבור ה-HTML ל-JavaScript (DOM Event Listeners)
  setupHTMLInterface();
  
  textAlign(CENTER, CENTER);
}

function modelLoaded() {
  console.log("✅ Model loaded!");
  handPose.detectStart(video, gotHands);
}

function gotHands(results) { predictions = results; }

function draw() {
  background(30); 

  // חישוב ריבוע הציור (משתמש בכל ה-windowWidth כי ה-UI צף מעליו!)
  let S = min(windowWidth, windowHeight) * 0.95;
  let startX = (windowWidth - S) / 2;
  let startY = (windowHeight - S) / 2;

  let cells = floor(gridSplit);
  let cellSize = S / cells;

  // ציור המצלמה בגריד
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      let cx = startX + i * cellSize;
      let cy = startY + j * cellSize;

      push();
      translate(cx + cellSize, cy); 
      scale(-1, 1); 
      image(video, 0, 0, cellSize, cellSize, 80, 0, 480, 480);
      pop();
    }
  }

  // ציור שכבת האמנות
  image(pg, startX, startY, S, S);

  handleDrawing(startX, S);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

// --- חיבור ה-HTML ל-JS ---
function setupHTMLInterface() {
  // 1. בחירת צבעים
  let circles = document.querySelectorAll('.color-circle');
  circles.forEach(circle => {
    circle.addEventListener('click', (e) => {
      circles.forEach(c => c.classList.remove('active'));
      document.getElementById('eraser-btn').classList.remove('active');
      
      e.target.classList.add('active');
      currentBrushColor = e.target.getAttribute('data-color');
      isEraser = false;
    });
  });

  // 2. כפתור מחק
  let eraserBtn = document.getElementById('eraser-btn');
  eraserBtn.addEventListener('click', () => {
    circles.forEach(c => c.classList.remove('active'));
    eraserBtn.classList.add('active');
    isEraser = true;
  });

  // 3. סליידר גודל
  let sizeSlider = document.getElementById('size-slider');
  sizeSlider.addEventListener('input', (e) => {
    brushSize = int(e.target.value);
    document.getElementById('size-val').innerText = brushSize;
  });

  // 4. סליידר שקיפות
  let opacitySlider = document.getElementById('opacity-slider');
  opacitySlider.addEventListener('input', (e) => {
    brushOpacity = int(e.target.value);
    let pct = floor(map(brushOpacity, 10, 255, 1, 100));
    document.getElementById('opacity-val').innerText = pct + "%";
  });

  // 5. סליידר גריד
  let gridSlider = document.getElementById('grid-slider');
  gridSlider.addEventListener('input', (e) => {
    gridSplit = int(e.target.value);
    document.getElementById('grid-val').innerText = gridSplit + "x" + gridSplit;
    
    if (gridSplit !== lastGridSplit) {
      lastGridSplit = gridSplit;
      rebuildCanvas();
    }
  });

  // 6. כפתורי Weave Modes
  let weaveBtns = document.querySelectorAll('.weave-btn');
  weaveBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      weaveBtns.forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      currentWeaveIndex = int(e.target.getAttribute('data-weave'));
    });
  });

  // 7. כפתורי פעולה תחתונים
  document.getElementById('undo-btn').addEventListener('click', undoAction);
  document.getElementById('clear-btn').addEventListener('click', clearCanvasAction);
  document.getElementById('save-btn').addEventListener('click', exportImage);
}

// --- לוגיקת הציור והאלגוריתמים ---
function modeMatches(i, j, mode) {
  if (mode === 'All') return true;
  if (mode === 'Odd Rows') return j % 2 === 0; 
  if (mode === 'Even Rows') return j % 2 !== 0;
  if (mode === 'Odd Cols') return i % 2 === 0;
  if (mode === 'Even Cols') return i % 2 !== 0;
  return true;
}

function undoAction() {
  if (drawHistory.length > 0) {
    let lastStrokeId = drawHistory[drawHistory.length - 1].strokeId;
    drawHistory = drawHistory.filter(dot => dot.strokeId !== lastStrokeId);
    rebuildCanvas();
  }
}

function clearCanvasAction() {
  pg.clear();
  drawHistory = []; 
  currentStrokeId = 0;
}

function handleDrawing(startX, S) {
  if (!predictions || predictions.length === 0) {
    wasDrawingLastFrame = false;
    return;
  }

  if (!wasDrawingLastFrame) {
    currentStrokeId++;
    wasDrawingLastFrame = true;
  }

  let cells = floor(gridSplit);
  let cellW_pg = 1000 / cells;
  let cellH_pg = 1000 / cells;

  for (let h = 0; h < predictions.length; h++) {
    let hand = predictions[h];
    let indexTip = hand.keypoints[8];
    
    // מיפוי האצבע ביחס לגודל הריבוע הדינמי שעל המסך
    let localX = map(indexTip.x, 560, 80, startX, startX + S);
    // מתרגמים את זה למיקום יחסי בתוך הריבוע הפנימי של ה-pg (בין 0 ל-cellW_pg)
    let pgX = map(localX, startX, startX + S, 0, 1000) / cells;
    let pgY = map(indexTip.y, 0, 480, 0, 1000) / cells;
    
    pgX = constrain(pgX, 0, cellW_pg);
    pgY = constrain(pgY, 0, cellH_pg);
    
    let dot = {
      nx: pgX / cellW_pg,
      ny: pgY / cellH_pg,
      c: isEraser ? 'eraser' : currentBrushColor, 
      ns: brushSize / cellW_pg, 
      o: brushOpacity,
      mode: weaveModes[currentWeaveIndex],
      strokeId: currentStrokeId 
    };
    
    drawHistory.push(dot); 
    drawDotToPG(dot, cells); 
  }
}

function rebuildCanvas() {
  pg.clear();
  let cells = floor(gridSplit);
  for (let dot of drawHistory) {
    drawDotToPG(dot, cells);
  }
}

function drawDotToPG(dot, cellsCount) {
  let cellW = 1000 / cellsCount;
  let cellH = 1000 / cellsCount;
  
  let lx = dot.nx * cellW;
  let ly = dot.ny * cellH;
  let actualSize = dot.ns * cellW; 
  
  let ctx = pg.drawingContext;
  
  if (dot.c === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(255, 255, 255, ${map(dot.o, 10, 255, 0.05, 1.0)})`;
  } else {
    ctx.globalCompositeOperation = 'source-over';
    let clr = color(dot.c);
    clr.setAlpha(dot.o);
    ctx.fillStyle = clr.toString();
    ctx.globalAlpha = 1.0; 
  }

  for (let i = 0; i < cellsCount; i++) {
    for (let j = 0; j < cellsCount; j++) {
      if (modeMatches(i, j, dot.mode)) {
        let globalX = i * cellW + lx;
        let globalY = j * cellH + ly;
        
        ctx.beginPath();
        ctx.rect(globalX - actualSize/2, globalY - actualSize/2, actualSize, actualSize);
        ctx.fill();
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function exportImage() {
  let outPG = createGraphics(1000, 1000);
  let cells = floor(gridSplit);
  let cellSize = 1000 / cells;

  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      let cx = i * cellSize;
      let cy = j * cellSize;

      outPG.push();
      outPG.translate(cx + cellSize, cy); 
      outPG.scale(-1, 1);
      outPG.image(video, 0, 0, cellSize, cellSize, 80, 0, 480, 480);
      outPG.pop();
    }
  }
  
  outPG.image(pg, 0, 0, 1000, 1000);
  save(outPG, 'my_tartan_grid.png');
  outPG.remove();
}

function keyPressed() {
  if (key === 'c' || key === 'C') clearCanvasAction();
  if (key === 's' || key === 'S') exportImage();
  if (key === 'z' || key === 'Z') undoAction();
}