window.VowelVanishGame = function VowelVanishGame({ movies, session, onStatsUpdated, onBack }) {
  // Config
  const [timerDuration, setTimerDuration] = React.useState(20); // 10s, 20s, 30s
  const [gameState, setGameState] = React.useState('setup'); // setup | playing | finished
  const [currentMovieIndex, setCurrentMovieIndex] = React.useState(0);
  const [timeLeft, setTimeLeft] = React.useState(20);
  const [userGuess, setUserGuess] = React.useState('');
  const [showHint, setShowHint] = React.useState(false);
  const [revealedVowels, setRevealedVowels] = React.useState(0);
  const [score, setScore] = React.useState(0);
  const [resultStatus, setResultStatus] = React.useState(null); // 'win' | 'timeout' | 'revealed'

  const currentMovie = movies[currentMovieIndex] || movies[0];

  // Timer Effect
  React.useEffect(() => {
    let interval = null;
    if (gameState === 'playing') {
      interval = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            handleTimeOut();
            return 0;
          }
          if (window.soundEngine && prev <= 5) {
            window.soundEngine.playTick();
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [gameState]);

  const handleStartGame = () => {
    setGameState('playing');
    setTimeLeft(timerDuration);
    setUserGuess('');
    setShowHint(false);
    setRevealedVowels(0);
    setResultStatus(null);
    if (window.soundEngine) window.soundEngine.playTick();
  };

  const handleNextMovie = () => {
    setCurrentMovieIndex((prev) => (prev + 1) % movies.length);
    handleStartGame();
  };

  const handleTimeOut = () => {
    setGameState('finished');
    setResultStatus('timeout');
    setScore(0);
    if (window.soundEngine) window.soundEngine.playBuzzer();
    submitResultToBackend(0, false);
  };

  const handleRevealClick = () => {
    if (gameState !== 'playing') return;
    setGameState('finished');
    setResultStatus('revealed');
    setScore(10);
    if (window.soundEngine) window.soundEngine.playFlip();
    submitResultToBackend(10, false);
  };

  const handleGuessSubmit = (e) => {
    e.preventDefault();
    if (!userGuess.trim() || gameState !== 'playing') return;

    const cleanInput = userGuess.trim().toLowerCase();
    const cleanTitle = currentMovie.title.toLowerCase();

    if (cleanInput === cleanTitle || (cleanTitle.includes(cleanInput) && cleanInput.length >= 4)) {
      const speedBonus = Math.floor((timeLeft / timerDuration) * 40);
      const points = 60 + speedBonus - (revealedVowels * 10);
      const finalScore = Math.max(points, 20);

      setGameState('finished');
      setResultStatus('win');
      setScore(finalScore);

      if (window.soundEngine) window.soundEngine.playWin();
      if (window.confetti) {
        window.confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
      }

      submitResultToBackend(finalScore, true);
    } else {
      if (window.soundEngine) window.soundEngine.playBuzzer();
      alert("❌ Incorrect guess! Check the consonants carefully.");
    }
  };

  const submitResultToBackend = (scoreEarned, won) => {
    const timeTaken = timerDuration - timeLeft;
    fetch('./api/stats/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session?.session_id,
        gameId: 'vowelvanish',
        movieTitle: currentMovie.title,
        timeTaken,
        score: scoreEarned,
        won
      })
    })
    .then(r => r.json())
    .then(() => {
      if (onStatsUpdated) onStatsUpdated();
    })
    .catch(err => console.warn('Submit stats error:', err));
  };

  // Helper to partially reveal vowels for extra assistance
  const getDisplayTitleWithVowels = () => {
    if (revealedVowels === 0) return currentMovie.vowelless;
    
    // Partially reveal vowels
    const title = currentMovie.title;
    let vowelCount = 0;
    return title.split('').map(char => {
      if (['A','E','I','O','U'].includes(char)) {
        vowelCount++;
        if (vowelCount <= revealedVowels) return char;
        return '_';
      }
      return char;
    }).join('');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* Top Header Navigation */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-2 transition"
        >
          <span>← Back to Games</span>
        </button>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">Puzzle #{currentMovieIndex + 1} of {movies.length}</span>
        </div>
      </div>

      {/* GAME SETUP SCREEN */}
      {gameState === 'setup' && (
        <div className="rounded-3xl glass-panel border border-cyan-500/30 p-8 sm:p-10 text-center max-w-2xl mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center text-3xl mx-auto mb-4">
            🔤
          </div>
          <h2 className="text-3xl font-black font-serif-cinzel text-cyan-300 mb-2">
            VowelVanish Challenge
          </h2>
          <p className="text-xs text-slate-300 mb-8 max-w-md mx-auto">
            All vowels (A, E, I, O, U) have been removed from famous movie titles. Decipher the vowelless string before the countdown timer hits 0!
          </p>

          <div className="space-y-6 text-left max-w-md mx-auto mb-8">
            <div>
              <label className="block text-xs font-bold text-cyan-300/90 uppercase tracking-wider mb-2">
                Timer Challenge Duration
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[10, 20, 30].map((sec) => (
                  <button
                    key={sec}
                    onClick={() => setTimerDuration(sec)}
                    className={`py-3 px-3 rounded-xl border text-xs font-bold transition ${
                      timerDuration === sec
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-md shadow-cyan-500/20'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    ⏱️ {sec} Seconds
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            onClick={handleStartGame}
            className="w-full max-w-md py-4 rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-400 to-cyan-500 text-slate-950 font-black text-base shadow-xl shadow-cyan-500/20 hover:brightness-110 transition active:scale-95"
          >
            Start Vowel Puzzle 🔠
          </button>
        </div>
      )}

      {/* ACTIVE GAME CARD */}
      {(gameState === 'playing' || gameState === 'finished') && (
        <div className="w-full max-w-2xl mx-auto rounded-3xl glass-panel border border-cyan-500/40 p-6 sm:p-8 text-slate-100 shadow-2xl">
          
          {/* Card Header & Timer */}
          <div className="flex items-center justify-between mb-6">
            <span className="px-3 py-1 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 text-xs font-bold">
              Category: {currentMovie.category}
            </span>

            <div className={`flex items-center gap-2 px-4 py-2 rounded-xl font-mono-code font-bold text-lg border ${
              timeLeft <= 4 
                ? 'bg-rose-500/20 text-rose-400 border-rose-500/40 animate-pulse'
                : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
            }`}>
              <span>⏱️</span>
              <span>{timeLeft}s</span>
            </div>
          </div>

          {/* VOWELLESS MOVIE DISPLAY CARD */}
          <div className="p-8 rounded-2xl bg-slate-950/90 border border-slate-800 text-center mb-6 shadow-inner">
            <span className="text-[10px] font-bold tracking-widest text-cyan-400 uppercase mb-3 block">
              Vowelless Movie Title
            </span>

            {/* Giant Letter Card */}
            <div className="text-3xl sm:text-5xl font-black font-mono-code tracking-[0.2em] text-cyan-300 py-4 border-y border-cyan-500/20 my-2 select-all">
              {getDisplayTitleWithVowels()}
            </div>

            <p className="text-xs text-slate-400 mt-2">
              Length: {currentMovie.title.length} characters (Vowels Stripped)
            </p>
          </div>

          {/* GAME PLAYING ACTIONS */}
          {gameState === 'playing' && (
            <div>
              {/* Optional Director/Year Hint */}
              {showHint ? (
                <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-xs text-cyan-200 mb-4 text-center">
                  💡 Hint: Directed by <strong>{currentMovie.director}</strong> ({currentMovie.year})
                </div>
              ) : (
                <div className="flex justify-between items-center text-xs mb-4">
                  <button
                    onClick={() => setShowHint(true)}
                    className="text-cyan-400 hover:underline font-bold"
                  >
                    💡 Show Director & Year Hint
                  </button>

                  <button
                    onClick={() => setRevealedVowels(v => v + 1)}
                    className="text-cyan-400 hover:underline font-bold"
                  >
                    🔤 Reveal 1 Vowel (-10 pts)
                  </button>
                </div>
              )}

              {/* Guess Input Form */}
              <form onSubmit={handleGuessSubmit} className="flex gap-2 mb-4">
                <input
                  type="text"
                  value={userGuess}
                  onChange={(e) => setUserGuess(e.target.value)}
                  placeholder="Enter full movie name..."
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-cyan-400 font-semibold uppercase"
                />
                <button
                  type="submit"
                  className="px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition"
                >
                  Submit
                </button>
              </form>

              <div className="text-right">
                <button
                  onClick={handleRevealClick}
                  className="text-xs text-slate-400 hover:text-cyan-300 underline"
                >
                  Give up & Reveal Answer →
                </button>
              </div>
            </div>
          )}

          {/* REVEALED RESULT SCREEN */}
          {gameState === 'finished' && (
            <div className="p-6 rounded-2xl bg-slate-950/90 border border-slate-800 text-center space-y-4">
              {resultStatus === 'win' && (
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-xs font-extrabold">
                  🎉 PUZZLE SOLVED! +{score} POINTS
                </div>
              )}
              {resultStatus === 'timeout' && (
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/40 text-xs font-extrabold">
                  ⏰ TIME EXPIRED!
                </div>
              )}
              {resultStatus === 'revealed' && (
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs font-extrabold">
                  🔤 ANSWER UNLOCKED (+10 PTS)
                </div>
              )}

              <div>
                <span className="text-[10px] text-slate-400 uppercase tracking-widest block mb-1">Actual Movie Title</span>
                <h3 className="text-3xl font-black font-serif-cinzel text-cyan-300">
                  {currentMovie.title} ({currentMovie.year})
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Directed by {currentMovie.director}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-900 text-xs text-slate-300 italic">
                "{currentMovie.quoteHint}"
              </div>

              <button
                onClick={handleNextMovie}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 text-slate-950 font-black text-sm shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
              >
                Next Vowel Puzzle →
              </button>
            </div>
          )}

        </div>
      )}
    </div>
  );
};
