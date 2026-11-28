window.CineHintGame = function CineHintGame({ movies, session, onStatsUpdated, onBack }) {
  // Game Setup Configuration
  const [selectedCategory, setSelectedCategory] = React.useState("ALL");
  const [timerDuration, setTimerDuration] = React.useState(30); // Configurable: 15s, 30s, 45s, 60s
  
  // Game Play State
  const [gameState, setGameState] = React.useState('setup'); // setup | playing | flipped
  const [currentMovieIndex, setCurrentMovieIndex] = React.useState(0);
  const [timeLeft, setTimeLeft] = React.useState(30);
  const [userGuess, setUserGuess] = React.useState('');
  const [hintLevel, setHintLevel] = React.useState(1);
  const [gameResult, setGameResult] = React.useState(null); // 'win' | 'timeout' | 'revealed'
  const [scoreEarned, setScoreEarned] = React.useState(0);

  // Filter movies by chosen category
  const filteredMovies = React.useMemo(() => {
    if (selectedCategory === "ALL") return movies;
    return movies.filter(m => m.category === selectedCategory);
  }, [movies, selectedCategory]);

  const currentMovie = filteredMovies[currentMovieIndex] || movies[0];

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
          if (window.soundEngine && prev <= 6) {
            window.soundEngine.playTick();
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [gameState]);

  // Start a new round
  const handleStartGame = () => {
    setGameState('playing');
    setTimeLeft(timerDuration);
    setUserGuess('');
    setHintLevel(1);
    setGameResult(null);
    if (window.soundEngine) window.soundEngine.playTick();
  };

  // Next Movie
  const handleNextMovie = () => {
    setCurrentMovieIndex((prev) => (prev + 1) % filteredMovies.length);
    handleStartGame();
  };

  // Handle Timeout (Card flips automatically when timer ends)
  const handleTimeOut = () => {
    setGameState('flipped');
    setGameResult('timeout');
    setScoreEarned(0);
    if (window.soundEngine) window.soundEngine.playBuzzer();
    submitResultToBackend(0, false);
  };

  // Handle Manual Reveal
  const handleRevealClick = () => {
    if (gameState !== 'playing') return;
    setGameState('flipped');
    setGameResult('revealed');
    setScoreEarned(10);
    if (window.soundEngine) window.soundEngine.playFlip();
    submitResultToBackend(10, false);
  };

  // Check Guess Submission
  const handleGuessSubmit = (e) => {
    e.preventDefault();
    if (!userGuess.trim() || gameState !== 'playing') return;

    const cleanInput = userGuess.trim().toLowerCase();
    const cleanTitle = currentMovie.title.toLowerCase();

    if (cleanInput === cleanTitle || cleanTitle.includes(cleanInput) && cleanInput.length >= 4) {
      // Calculate speed bonus points based on remaining time percentage
      const speedBonus = Math.floor((timeLeft / timerDuration) * 50);
      const points = 50 + speedBonus;

      setGameState('flipped');
      setGameResult('win');
      setScoreEarned(points);
      
      if (window.soundEngine) window.soundEngine.playWin();
      if (window.confetti) {
        window.confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      }

      submitResultToBackend(points, true);
    } else {
      if (window.soundEngine) window.soundEngine.playBuzzer();
      alert("❌ Incorrect guess! Try again or unlock another hint.");
    }
  };

  // Add extra time from reward ad
  const handleAddRewardTime = () => {
    setTimeLeft(t => t + 10);
  };

  // Submit Stats to Server
  const submitResultToBackend = (score, won) => {
    const timeTaken = timerDuration - timeLeft;
    fetch('./api/stats/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session?.session_id,
        gameId: 'cinehint',
        movieTitle: currentMovie.title,
        timeTaken,
        score,
        won
      })
    })
    .then(r => r.json())
    .then(() => {
      if (onStatsUpdated) onStatsUpdated();
    })
    .catch(err => console.warn('Submit stats error:', err));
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
          <span className="text-xs text-slate-400">Movie #{currentMovieIndex + 1} of {filteredMovies.length}</span>
        </div>
      </div>

      {/* GAME SETUP SCREEN */}
      {gameState === 'setup' && (
        <div className="rounded-3xl glass-panel-gold p-8 sm:p-10 border border-amber-500/30 text-center max-w-2xl mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center text-3xl mx-auto mb-4">
            🎬
          </div>
          <h2 className="text-3xl font-black font-serif-cinzel text-amber-300 mb-2">
            CineHint Setup
          </h2>
          <p className="text-xs text-slate-300 mb-8 max-w-md mx-auto">
            Configure movie category and hint timer before starting. When the timer hits 0, the card flips to reveal the film!
          </p>

          <div className="space-y-6 text-left max-w-md mx-auto mb-8">
            {/* Category Selector */}
            <div>
              <label className="block text-xs font-bold text-amber-300/90 uppercase tracking-wider mb-2">
                Select Category
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(window.GAME_CATEGORIES || ["ALL", "Sci-Fi", "Classics"]).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition ${
                      selectedCategory === cat
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-500/20'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Timer Duration Configurator */}
            <div>
              <label className="block text-xs font-bold text-amber-300/90 uppercase tracking-wider mb-2">
                Timer Duration
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[15, 30, 45, 60].map((seconds) => (
                  <button
                    key={seconds}
                    onClick={() => setTimerDuration(seconds)}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition ${
                      timerDuration === seconds
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-500/20'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    ⏱️ {seconds}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            onClick={handleStartGame}
            className="w-full max-w-md py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-slate-950 font-black text-base shadow-xl shadow-amber-500/20 hover:brightness-110 transition active:scale-95"
          >
            Start Movie Hint Timer 🚀
          </button>
        </div>
      )}

      {/* ACTIVE GAME CARD (3D PERSPECTIVE FLIPPER) */}
      {(gameState === 'playing' || gameState === 'flipped') && (
        <div className="perspective-1000 w-full mb-6">
          <div className={`relative w-full rounded-3xl transform-style-3d ${gameState === 'flipped' ? 'rotate-y-180' : ''}`}>
            
            {/* FRONT OF CARD (HINT DISPLAY & TIMER) */}
            <div className="w-full rounded-3xl card-face-gold p-6 sm:p-8 text-slate-100 backface-hidden shadow-2xl">
              
              {/* Card Header & Timer Bar */}
              <div className="flex items-center justify-between mb-6">
                <span className="px-3 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30 text-xs font-bold">
                  {currentMovie.category} • Difficulty: {currentMovie.difficulty}
                </span>

                <div className={`flex items-center gap-2 px-4 py-2 rounded-xl font-mono-code font-bold text-lg border ${
                  timeLeft <= 5 
                    ? 'bg-rose-500/20 text-rose-400 border-rose-500/40 animate-bounce'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}>
                  <span>⏱️</span>
                  <span>{timeLeft}s</span>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden mb-6 border border-slate-800">
                <div 
                  className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-1000 ease-linear"
                  style={{ width: `${(timeLeft / timerDuration) * 100}%` }}
                ></div>
              </div>

              {/* Movie Hint Box */}
              <div className="p-6 sm:p-8 rounded-2xl bg-slate-950/80 border border-slate-800 text-center mb-6">
                <span className="text-[10px] font-bold tracking-widest text-amber-400 uppercase mb-2 block">
                  Movie Hint Clue #{hintLevel}
                </span>
                <p className="text-base sm:text-xl font-medium text-slate-100 leading-relaxed italic">
                  "{currentMovie.hints[hintLevel - 1]}"
                </p>
              </div>

              {/* Progressive Hint Unlocker */}
              <div className="flex items-center justify-between text-xs mb-6 text-slate-400 px-1">
                <span>Total Hints Available: {currentMovie.hints.length}</span>
                {hintLevel < currentMovie.hints.length && (
                  <button
                    onClick={() => setHintLevel(h => h + 1)}
                    className="text-amber-400 font-bold hover:underline"
                  >
                    💡 Unlock Next Clue ({currentMovie.hints.length - hintLevel} left)
                  </button>
                )}
              </div>

              {/* Guess Input Form */}
              <form onSubmit={handleGuessSubmit} className="flex gap-2 mb-4">
                <input
                  type="text"
                  value={userGuess}
                  onChange={(e) => setUserGuess(e.target.value)}
                  placeholder="Type the movie title..."
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-amber-400 font-semibold"
                />
                <button
                  type="submit"
                  className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition"
                >
                  Submit Guess
                </button>
              </form>

              {/* Reveal Card Action */}
              <div className="flex justify-between items-center text-xs">
                <button
                  onClick={handleRevealClick}
                  className="text-slate-400 hover:text-amber-300 underline font-semibold"
                >
                  Give up & Reveal Movie Card →
                </button>
              </div>

              {/* Sponsor Ad Reward Slot */}
              <window.AdBanner type="reward" onAdWatched={handleAddRewardTime} />
            </div>

            {/* BACK OF CARD (REVEALED MOVIE ANSWER & TRIVIA) */}
            <div className="absolute inset-0 w-full rounded-3xl card-face-gold p-6 sm:p-8 text-slate-100 rotate-y-180 backface-hidden shadow-2xl overflow-y-auto">
              
              <div className="text-center mb-6">
                {gameResult === 'win' && (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-xs font-extrabold mb-3">
                    🎉 CORRECT GUESS! +{scoreEarned} PTS
                  </div>
                )}
                {gameResult === 'timeout' && (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/40 text-xs font-extrabold mb-3">
                    ⏰ TIME'S UP! CARD FLIPPED
                  </div>
                )}
                {gameResult === 'revealed' && (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-extrabold mb-3">
                    🎴 MOVIE REVEALED (+10 PTS)
                  </div>
                )}

                <h3 className="text-3xl sm:text-4xl font-black font-serif-cinzel text-amber-300 tracking-wider">
                  {currentMovie.title} ({currentMovie.year})
                </h3>
                <p className="text-xs font-semibold text-slate-400 mt-1">
                  Directed by {currentMovie.director} • Category: {currentMovie.category}
                </p>
              </div>

              {/* Movie Quote Highlight */}
              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 text-center mb-6">
                <span className="text-[10px] font-bold text-amber-400 uppercase tracking-widest block mb-1">
                  Famous Quote
                </span>
                <p className="text-sm font-medium italic text-slate-200">
                  "{currentMovie.quoteHint}"
                </p>
              </div>

              {/* All Hints Breakdown */}
              <div className="space-y-2 mb-6 text-xs text-slate-300">
                <h4 className="font-bold text-amber-300 uppercase tracking-wider">All Clues Revealed:</h4>
                {currentMovie.hints.map((h, i) => (
                  <div key={i} className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
                    • {h}
                  </div>
                ))}
              </div>

              {/* Trivia */}
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200 mb-6">
                <strong>🍿 Cinema Trivia:</strong> {currentMovie.trivia}
              </div>

              {/* Next Round Button */}
              <div className="flex gap-3">
                <button
                  onClick={handleNextMovie}
                  className="flex-1 py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/20 hover:brightness-110 transition"
                >
                  Next Movie Clue →
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};
