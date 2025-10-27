/* --- Part 1: Get references to our HTML elements --- */
const playButton = document.getElementById('play-button');
const messageEl = document.getElementById('message');
const answerButtonsEl = document.getElementById('answer-buttons');
const scoreEl = document.getElementById('score');
const levelEl = document.getElementById('level');
const trialsEl = document.getElementById('trials');
const levelSelectEl = document.getElementById('level-select');
const practiceButton = document.getElementById('practice-button'); // NEW

/* --- Part 2: Setup the Audio --- */
const audioContext = new (window.AudioContext || window.webkitAudioContext)();

/* --- Part 3: Define our notes --- */
const noteFrequencies = {
    'C': 261.63,
    'D': 293.66,
    'E': 329.63,
    'F': 349.23,
    'G': 392.00,
    'A': 440.00,
    'B': 493.88,
};
const notes = Object.keys(noteFrequencies);
const MAX_TRIALS = 3;

/* --- Part 4: Game state variables --- */
let score = 0;
let currentLevel = 1;
let trialsLeft = MAX_TRIALS;
let sequenceToGuess = [];
let userGuessSequence = [];
let isPlayingSequence = false;
let isPracticeMode = false; // NEW: Feature 1 state

/* --- Part 5: Core Functions --- */

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Plays a single note.
 * This is memory-safe. The oscillator is created, plays, stops,
 * and is then automatically cleaned up by the browser's garbage collector.
 */
function playNote(frequency) {
    return new Promise((resolve) => {
        const oscillator = audioContext.createOscillator();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
        oscillator.connect(audioContext.destination);
        oscillator.start();
        oscillator.onended = resolve;
        oscillator.stop(audioContext.currentTime + 0.4);
    });
}

/**
 * Plays the full sequence of notes for the current round.
 */
async function playSequence() {
    isPlayingSequence = true;
    playButton.disabled = true;
    playButton.textContent = "Listening...";
    
    await wait(500); 
    
    for (const note of sequenceToGuess) {
        await playNote(noteFrequencies[note]);
        await wait(200);
    }
    
    isPlayingSequence = false;
    playButton.disabled = false;
    playButton.textContent = "Replay Sequence";
    messageEl.textContent = `Your turn! Guess ${currentLevel} note(s).`;
    messageEl.className = 'info';
}

/**
 * Starts a new round of the game.
 */
function playNewRound() {
    // If we're in practice mode, exit it to start the game
    if (isPracticeMode) {
        togglePracticeMode();
    }
    
    userGuessSequence = [];
    trialsLeft = MAX_TRIALS;
    sequenceToGuess = [];
    
    for (let i = 0; i < currentLevel; i++) {
        const randomNoteIndex = Math.floor(Math.random() * notes.length);
        sequenceToGuess.push(notes[randomNoteIndex]);
    }
    
    updateDisplays();
    playSequence();
}

/**
 * Shows the correct answer when the user runs out of trials.
 */
function showAnswer() {
    messageEl.textContent = `Out of trials! The answer was: ${sequenceToGuess.join(', ')}`;
    messageEl.className = 'wrong';
    
    setTimeout(playNewRound, 3000);
}

/**
 * NEW: Renamed from handleGuess to handle a click on any answer button.
 * This now handles BOTH practice mode and game mode.
 * @param {string} note - The note name the user clicked (e.g., "C").
 */
function handleAnswerButtonClick(note) {
    // --- FEATURE 1: PRACTICE MODE ---
    if (isPracticeMode) {
        playNote(noteFrequencies[note]);
        return; // Exit here, don't process as a game guess
    }
    
    // --- GAME LOGIC (if not in practice mode) ---
    if (isPlayingSequence || sequenceToGuess.length === 0) return;
    
    userGuessSequence.push(note);
    const currentIndex = userGuessSequence.length - 1;
    
    // 1. Check if the current guess is correct
    if (note === sequenceToGuess[currentIndex]) {
        messageEl.textContent = 'Correct so far...';
        messageEl.className = 'correct';

        // 2. Check if the user has completed the whole sequence
        if (userGuessSequence.length === sequenceToGuess.length) {
            // --- ROUND WON ---
            messageEl.textContent = 'Level Complete!';
            messageEl.className = 'correct';
            score++;
            saveProgress(); // NEW: Save progress on win
            
            setTimeout(playNewRound, 1500);
        }
    } else {
        // --- WRONG GUESS ---
        trialsLeft--;
        messageEl.textContent = `Wrong! ${trialsLeft} trial(s) left.`;
        messageEl.className = 'wrong';
        userGuessSequence = []; 
        
        if (trialsLeft === 0) {
            showAnswer();
        }
    }
    
    updateDisplays();
}

/**
 * Updates all the text for score, level, and trials.
 */
function updateDisplays() {
    scoreEl.textContent = score;
    levelEl.textContent = currentLevel;
    trialsEl.textContent = trialsLeft;
}

/**
 * Sets up the level selection buttons.
 */
function setupLevelButtons() {
    levelSelectEl.addEventListener('click', (e) => {
        if (e.target.classList.contains('level-btn')) {
            currentLevel = parseInt(e.target.dataset.level, 10);
            score = 0; // Reset score when changing level
            saveProgress(); // NEW: Save the new level
            
            // Update active class
            levelSelectEl.querySelectorAll('.level-btn').forEach(btn => {
                btn.classList.remove('active');
            });
            e.target.classList.add('active');
            
            playButton.textContent = "Start Game";
            messageEl.textContent = `Level ${currentLevel} selected. Press "Start"!`;
            messageEl.className = 'info';
            sequenceToGuess = []; // Clear sequence
            updateDisplays();
        }
    });
}

/**
 * NEW: Toggles the practice mode on and off.
 */
function togglePracticeMode() {
    isPracticeMode = !isPracticeMode;
    
    if (isPracticeMode) {
        practiceButton.classList.add('active');
        messageEl.textContent = 'Practice Mode: Click any note to hear it.';
        messageEl.className = 'info';
        document.body.classList.add('practice-mode');
        playButton.textContent = 'Start Game';
        sequenceToGuess = []; // Clear game sequence
    } else {
        practiceButton.classList.remove('active');
        messageEl.textContent = 'Practice mode off. Press "Start" to play.';
        messageEl.className = '';
        document.body.classList.remove('practice-mode');
    }
}

// --- FEATURE 2: SAVE AND LOAD PROGRESS ---

/**
 * NEW: Saves score and level to localStorage.
 */
function saveProgress() {
    localStorage.setItem('earTrainerScore', score);
    localStorage.setItem('earTrainerLevel', currentLevel);
}

/**
 * NEW: Loads score and level from localStorage when the page loads.
 */
function loadProgress() {
    const savedScore = localStorage.getItem('earTrainerScore');
    const savedLevel = localStorage.getItem('earTrainerLevel');
    
    if (savedScore) {
        score = parseInt(savedScore, 10);
    }
    if (savedLevel) {
        currentLevel = parseInt(savedLevel, 10);
    }
    
    // Update active level button to match loaded level
    levelSelectEl.querySelector(`[data-level="${currentLevel}"]`).classList.add('active');
    
    messageEl.textContent = 'Progress loaded. Press "Start Game" to play!';
    messageEl.className = 'info';
    updateDisplays();
}

/* --- Part 6: Initialization (Run when the page loads) --- */
function init() {
    // 1. Create the answer buttons dynamically
    notes.forEach(note => {
        const button = document.createElement('button');
        button.textContent = note;
        // NEW: Connect to the multi-purpose button handler
        button.addEventListener('click', () => handleAnswerButtonClick(note));
        answerButtonsEl.appendChild(button);
    });

    // 2. Setup the level buttons
    setupLevelButtons();
    
    // 3. NEW: Setup the practice mode button
    practiceButton.addEventListener('click', togglePracticeMode);
    
    // 4. Attach the main play button listener
    playButton.addEventListener('click', () => {
        // This button now always starts a new round
        // or replays the current sequence
        if (sequenceToGuess.length === 0) {
            playNewRound();
        } else {
            playSequence();
        }
    });
    
    // 5. NEW: Load progress as soon as the app starts
    // We add a 'active' to level 1 by default, loadProgress will fix it.
    levelSelectEl.querySelector(`[data-level="1"]`).classList.add('active');
    loadProgress();
}

// Run the initialization function
init();
