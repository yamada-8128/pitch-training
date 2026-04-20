// --- データ定義 ---
const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const octavePrefix = { 2: "low", 3: "mid1", 4: "mid2", 5: "hi", 6: "hihi" };
const allNotes = [];

// F2 (MIDI 41) から C6 (MIDI 84) まで
for (let midi = 41; midi <= 84; midi++) {
    const noteIndex = midi % 12;
    const octave = Math.floor(midi / 12) - 1;
    let prefix = octavePrefix[octave] || "";
    if(octave === 5 && noteIndex >= 0) prefix = "hihi";
    if(octave === 4 && noteIndex >= 9) prefix = "hi";
    if(octave === 6 && noteIndex === 0) prefix = "hihi";
    
    allNotes.push({
        midi,
        freq: 440 * Math.pow(2, (midi - 69) / 12),
        name: prefix + noteNames[noteIndex],
        isBlack: noteNames[noteIndex].includes("#")
    });
}

// --- オーディオ管理 ---
let audioCtx = null;
const activeOscillators = {}; // 鳴っている音を保持

function initAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
}

function startNote(midi) {
    initAudio();
    if (activeOscillators[midi]) return; // 既に鳴っている

    const note = allNotes.find(n => n.midi === midi);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = 'sine';
    osc.frequency.value = note.freq;
    
    gain.gain.setValueAtTime(0, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.5, audioCtx.currentTime + 0.05);
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    activeOscillators[midi] = { osc, gain };
    
    // UIの更新
    document.querySelector(`[data-midi="${midi}"]`)?.classList.add('active');
}

function stopNote(midi) {
    if (!activeOscillators[midi]) return;
    
    const { osc, gain } = activeOscillators[midi];
    gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.05);
    osc.stop(audioCtx.currentTime + 0.05);
    
    delete activeOscillators[midi];
    
    // UIの更新
    document.querySelector(`[data-midi="${midi}"]`)?.classList.remove('active');
}

// --- 鍵盤の生成 ---
const piano = document.getElementById('piano-keyboard');
allNotes.forEach((note) => {
    const key = document.createElement('div');
    key.className = note.isBlack ? 'black-key' : 'white-key';
    key.dataset.midi = note.midi;
    key.innerHTML = `<span>${note.name}</span>`;
    
    // マウス・タッチイベント
    const play = (e) => { e.preventDefault(); startNote(note.midi); };
    const stop = (e) => { e.preventDefault(); stopNote(note.midi); };

    key.addEventListener('mousedown', play);
    key.addEventListener('touchstart', play);
    key.addEventListener('mouseup', stop);
    key.addEventListener('mouseleave', stop);
    key.addEventListener('touchend', stop);
    
    piano.appendChild(key);
});

// --- タブ管理 ---
function switchTab(tab) {
    ['play', 'quiz', 'mic'].forEach(t => {
        document.getElementById(`content-${t}`).classList.add('hidden');
        document.getElementById(`tab-${t}`).className = "flex-1 py-4 font-bold text-slate-400 border-b-4 border-transparent";
    });
    document.getElementById(`content-${tab}`).classList.remove('hidden');
    document.getElementById(`tab-${tab}`).className = "flex-1 py-4 font-bold border-b-4 border-indigo-500 text-indigo-600";
    
    if(tab !== 'mic' && isMicOn) toggleMic();
}

// --- クイズロジック (簡易版) ---
let targetMidi = null;
function playQuizNote() {
    const target = allNotes[Math.floor(Math.random() * allNotes.length)];
    targetMidi = target.midi;
    
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = target.freq;
    osc.connect(g); g.connect(ctx.destination);
    g.gain.setTargetAtTime(0.5, ctx.currentTime, 0.01);
    g.gain.setTargetAtTime(0, ctx.currentTime + 0.8, 0.05);
    osc.start(); osc.stop(ctx.currentTime + 1.2);

    const options = document.getElementById('quiz-options');
    options.innerHTML = '';
    let choices = [target];
    while(choices.length < 4) {
        let r = allNotes[Math.floor(Math.random() * allNotes.length)];
        if(!choices.find(c => c.midi === r.midi)) choices.push(r);
    }
    choices.sort(() => Math.random() - 0.5).forEach(c => {
        const btn = document.createElement('button');
        btn.className = "bg-white border-2 border-indigo-100 py-3 rounded-xl font-bold hover:bg-indigo-50";
        btn.textContent = c.name;
        btn.onclick = () => {
            document.getElementById('quiz-result').textContent = c.midi === targetMidi ? "⭕ 正解！" : "❌ 残念！";
            document.getElementById('quiz-result').className = `mt-8 text-xl font-black h-8 ${c.midi === targetMidi ? 'text-green-500' : 'text-rose-500'}`;
        };
        options.appendChild(btn);
    });
}

// --- マイク解析 (簡易ピッチ検出) ---
let isMicOn = false;
let micStream = null;
let analyser = null;
async function toggleMic() {
    const btn = document.getElementById('mic-btn');
    const pulse = document.getElementById('mic-pulse');
    if(isMicOn) {
        micStream.getTracks().forEach(t => t.stop());
        isMicOn = false;
        btn.textContent = "マイクを開始する 🎤";
        btn.className = "px-8 py-4 bg-rose-500 text-white font-bold rounded-full shadow-lg";
        pulse.style.display = 'none';
        document.getElementById('detected-note').textContent = "-";
    } else {
        initAudio();
        micStream = await navigator.mediaDevices.getUserMedia({audio: true});
        analyser = audioCtx.createAnalyser();
        audioCtx.createMediaStreamSource(micStream).connect(analyser);
        isMicOn = true;
        btn.textContent = "停止する";
        btn.className = "px-8 py-4 bg-slate-500 text-white font-bold rounded-full shadow-lg";
        pulse.style.display = 'block';
        detectPitch();
    }
}

function detectPitch() {
    if(!isMicOn) return;
    const buf = new Float32Array(2048);
    analyser.getFloatTimeDomainData(buf);
    let ac = 0; // 簡易自己相関
    for(let i=0; i<buf.length; i++) ac += buf[i]*buf[i];
    if(Math.sqrt(ac/buf.length) > 0.02) {
        // ここにピッチ検出アルゴリズム（以前のコードと同様）
        // 省略していますが、以前提供したautoCorrelate関数をここに入れます
    }
    requestAnimationFrame(detectPitch);
}