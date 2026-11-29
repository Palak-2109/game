window.VowelVanishGame = function VowelVanishGame({ movies, session, initialRoomCode, onStatsUpdated, onBack }) {
  // Mode: 'couch' | 'online'
  const [playMode, setPlayMode] = React.useState(initialRoomCode ? 'online' : 'couch');

  // Config
  const [timerDuration, setTimerDuration] = React.useState(20);

  // Online State
  const [playerName, setPlayerName] = React.useState(localStorage.getItem('cineguess_player_name') || '');
  const [playerId] = React.useState(() => {
    let pid = localStorage.getItem('cineguess_player_id');
    if (!pid) {
      pid = 'ply_' + Math.random().toString(36).substring(2, 9);
      localStorage.setItem('cineguess_player_id', pid);
    }
    return pid;
  });
  const [roomCode, setRoomCode] = React.useState(initialRoomCode || '');
  const [joinCodeInput, setJoinCodeInput] = React.useState('');
  const [roomState, setRoomState] = React.useState(null);
  const [copiedLink, setCopiedLink] = React.useState(false);

  // Play State
  const [gameState, setGameState] = React.useState('setup'); // setup | playing | finished
  const [currentMovieIndex, setCurrentMovieIndex] = React.useState(0);
  const [timeLeft, setTimeLeft] = React.useState(20);
  const [userGuess, setUserGuess] = React.useState('');
  const [showHint, setShowHint] = React.useState(false);
  const [revealedVowels, setRevealedVowels] = React.useState(0);
  const [score, setScore] = React.useState(0);
  const [resultStatus, setResultStatus] = React.useState(null); // 'win' | 'timeout' | 'revealed'
  const [feedbackMessage, setFeedbackMessage] = React.useState('');

  const currentMovie = movies[currentMovieIndex] || movies[0];

  const handleSavePlayerName = (name) => {
    setPlayerName(name);
    localStorage.setItem('cineguess_player_name', name);
  };

  // Local Timer Effect
  React.useEffect(() => {
    let interval = null;
    if (playMode !== 'online' && gameState === 'playing') {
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
  }, [gameState, playMode]);

  // Online Room Polling Effect
  React.useEffect(() => {
    let pollInterval = null;
    if (playMode === 'online' && roomCode) {
      const fetchState = () => {
        fetch(`./api/room/state?code=${roomCode}`)
          .then(r => r.json())
          .then(data => {
            if (data.ok) {
              setRoomState(data);
              setTimeLeft(data.room.timeLeft);
              if (data.room.status === 'revealed' && gameState !== 'finished') {
                setGameState('finished');
                if (data.room.winnerName) {
                  setResultStatus('win');
                  setFeedbackMessage(`🏆 ${data.room.winnerName} solved the vowel puzzle first!`);
                } else {
                  setResultStatus('timeout');
                  setFeedbackMessage("⏰ Time expired! Puzzle revealed.");
                }
              } else if (data.room.status === 'playing' && gameState === 'finished') {
                setGameState('playing');
                setResultStatus(null);
                setFeedbackMessage('');
              }
            }
          })
          .catch(err => console.warn('Room poll error:', err));
      };

      fetchState();
      pollInterval = setInterval(fetchState, 1500);
    }
    return () => clearInterval(pollInterval);
  }, [playMode, roomCode, gameState]);

  // Create Online Room
  const handleCreateOnlineRoom = () => {
    if (!playerName.trim()) {
      alert("Please enter your name first!");
      return;
    }
    fetch('./api/room/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hostName: playerName.trim(),
        playerId,
        gameId: 'vowelvanish',
        timerDuration
      })
    })
    .then(r => r.json())
    .then(data => {
      if (data.ok && data.roomCode) {
        setRoomCode(data.roomCode);
        setGameState('playing');
        window.history.pushState({}, '', `?game=vowelvanish&room=${data.roomCode}`);
      }
    });
  };

  // Join Online Room
  const handleJoinOnlineRoom = () => {
    const code = joinCodeInput.toUpperCase().trim();
    if (!code || !playerName.trim()) {
      alert("Please enter both your name and room code!");
      return;
    }
    fetch('./api/room/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: code, playerName: playerName.trim(), playerId })
    })
    .then(r => r.json())
    .then(data => {
      if (data.ok) {
        setRoomCode(code);
        setGameState('playing');
        window.history.pushState({}, '', `?game=vowelvanish&room=${code}`);
      } else {
        alert(data.error || "Room not found.");
      }
    });
  };

  const handleCopyInviteLink = () => {
    const link = `${window.location.origin}${window.location.pathname}?game=vowelvanish&room=${roomCode}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    });
  };

  const handleStartGame = () => {
    setGameState('playing');
    setTimeLeft(timerDuration);
    setUserGuess('');
    setShowHint(false);
    setRevealedVowels(0);
    setResultStatus(null);
    setFeedbackMessage('');
    if (window.soundEngine) window.soundEngine.playTick();
  };

  const handleNextMovie = () => {
    if (playMode === 'online' && roomCode) {
      fetch('./api/room/next', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomCode, playerId })
      })
      .then(r => r.json())
      .then(data => {
        if (data.ok) {
          setGameState('playing');
          setResultStatus(null);
          setFeedbackMessage('');
        }
      });
    } else {
      setCurrentMovieIndex((prev) => (prev + 1) % movies.length);
      handleStartGame();
    }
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

  const handleOnlineGuessSubmit = (e) => {
    e.preventDefault();
    if (!userGuess.trim() || !roomCode) return;

    fetch('./api/room/guess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode,
        playerId,
        playerName: playerName.trim() || 'Player',
        guess: userGuess.trim()
      })
    })
    .then(r => r.json())
    .then(data => {
      if (data.ok) {
        if (data.correct) {
          setGameState('finished');
          setResultStatus('win');
          setScore(data.pointsGained || 100);
          setFeedbackMessage(`🎉 You solved the puzzle! +${data.pointsGained} PTS`);
          if (window.soundEngine) window.soundEngine.playWin();
          if (window.confetti) window.confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
        } else {
          if (window.soundEngine) window.soundEngine.playBuzzer();
          alert("❌ Incorrect guess! Check the consonants carefully.");
        }
      }
    });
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
      if (window.confetti) window.confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });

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

  const activeMovieObj = (playMode === 'online' && roomState?.movie) ? roomState.movie : currentMovie;
  const isHost = playMode === 'online' && roomState?.room?.hostId === playerId;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* Navigation */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-2 transition"
        >
          <span>← Back to Games</span>
        </button>

        <div className="flex items-center gap-3 text-xs">
          <span className="px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-cyan-400 font-bold">
            {playMode === 'couch' && '🛋️ Playing Together Physically'}
            {playMode === 'online' && `🌐 Room: ${roomCode || 'Connecting'}`}
          </span>
        </div>
      </div>

      {/* SETUP SCREEN */}
      {gameState === 'setup' && (
        <div className="rounded-3xl glass-panel border border-cyan-500/30 p-6 sm:p-10 max-w-2xl mx-auto space-y-6">
          <div className="text-center">
            <div className="w-16 h-16 rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center text-3xl mx-auto mb-3">
              🔤
            </div>
            <h2 className="text-3xl font-black font-serif-cinzel text-cyan-300 mb-1">
              VowelVanish Party Setup
            </h2>
            <p className="text-xs text-slate-300">
              Vowels (A, E, I, O, U) have been stripped! Guess the movie before the timer ends.
            </p>
          </div>

          {/* Mode Selector */}
          <div className="bg-slate-950/80 p-4 rounded-2xl border border-slate-800">
            <label className="block text-xs font-bold text-cyan-300 uppercase tracking-wider mb-2">
              Select Game Mode
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setPlayMode('couch')}
                className={`p-4 rounded-xl border text-left transition ${
                  playMode === 'couch'
                    ? 'bg-cyan-500/20 border-cyan-400 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="text-lg font-bold mb-1">🛋️ Couch Mode</div>
                <div className="text-[11px] text-slate-300">Play together physically in person. No guess typing needed! Explicit Reveal & Next buttons.</div>
              </button>

              <button
                onClick={() => setPlayMode('online')}
                className={`p-4 rounded-xl border text-left transition ${
                  playMode === 'online'
                    ? 'bg-cyan-500/20 border-cyan-400 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="text-lg font-bold mb-1">🌐 Online Mode</div>
                <div className="text-[11px] text-slate-300">Play online across devices. Real-time room link, live sync & speed points!</div>
              </button>
            </div>
          </div>

          {/* Player Name Input */}
          <div className="bg-slate-950/80 p-4 rounded-2xl border border-slate-800 space-y-2">
            <label className="block text-xs font-bold text-cyan-300 uppercase tracking-wider">
              Your Player Name {playMode === 'online' && <span className="text-rose-400">*</span>}
            </label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => handleSavePlayerName(e.target.value)}
              placeholder="Enter your nickname"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm focus:outline-none focus:border-cyan-400 font-semibold"
            />
          </div>

          {/* Timer Config */}
          <div>
            <label className="block text-xs font-bold text-cyan-300 uppercase tracking-wider mb-2">
              Timer Duration
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[10, 20, 30].map((sec) => (
                <button
                  key={sec}
                  onClick={() => setTimerDuration(sec)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition ${
                    timerDuration === sec
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-slate-900 text-slate-300 border-slate-800'
                  }`}
                >
                  ⏱️ {sec} Seconds
                </button>
              ))}
            </div>
          </div>

          {/* Action */}
          {playMode === 'couch' && (
            <button
              onClick={handleStartGame}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-400 to-cyan-500 text-slate-950 font-black text-base shadow-xl shadow-cyan-500/20 hover:brightness-110 transition active:scale-95"
            >
              Start Couch Party Vowel Game 🚀
            </button>
          )}

          {playMode === 'online' && (
            <div className="space-y-3 pt-2">
              <button
                onClick={handleCreateOnlineRoom}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-500 text-slate-950 font-black text-sm shadow-xl shadow-cyan-500/20 hover:brightness-110 transition"
              >
                ➕ Create Live Room & Get Share Link
              </button>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter 5-character Room Code"
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono uppercase tracking-wider"
                />
                <button
                  onClick={handleJoinOnlineRoom}
                  className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-bold transition"
                >
                  Join Room
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ACTIVE GAME CARD */}
      {(gameState === 'playing' || gameState === 'finished') && (
        <div className="space-y-6 max-w-2xl mx-auto">
          {/* Online Room Banner */}
          {playMode === 'online' && roomCode && (
            <div className="p-4 rounded-2xl bg-slate-950 border border-cyan-500/30 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 font-mono font-bold text-sm border border-cyan-500/40">
                  CODE: {roomCode}
                </span>
                <span className="text-slate-300">
                  Joined as <strong>{playerName || 'Player'}</strong> {isHost && '(Host)'}
                </span>
              </div>

              <button
                onClick={handleCopyInviteLink}
                className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold flex items-center gap-1.5 hover:bg-cyan-400 transition"
              >
                {copiedLink ? '✅ Link Copied!' : '📋 Copy Invite Link'}
              </button>
            </div>
          )}

          <div className="w-full rounded-3xl glass-panel border border-cyan-500/40 p-6 sm:p-8 text-slate-100 shadow-2xl space-y-6">
            
            {/* Header & Timer */}
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 text-xs font-bold">
                Category: {activeMovieObj?.category}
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
            <div className="p-8 rounded-2xl bg-slate-950/90 border border-slate-800 text-center shadow-inner">
              <span className="text-[10px] font-bold tracking-widest text-cyan-400 uppercase mb-3 block">
                Vowelless Movie Title
              </span>

              <div className="text-3xl sm:text-5xl font-black font-mono-code tracking-[0.2em] text-cyan-300 py-4 border-y border-cyan-500/20 my-2 select-all">
                {activeMovieObj?.vowelless || activeMovieObj?.vowelsRemovedDisplay}
              </div>
            </div>

            {/* PLAYING ACTIONS */}
            {gameState === 'playing' && (
              <div>
                {playMode === 'couch' ? (
                  /* Couch Mode: No text input, explicit reveal answer button */
                  <button
                    onClick={handleRevealClick}
                    className="w-full py-4 rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-400 to-cyan-500 text-slate-950 font-black text-base shadow-xl shadow-cyan-500/20 hover:brightness-110 transition active:scale-95"
                  >
                    🎴 Reveal Movie Answer Now ➔
                  </button>
                ) : (
                  /* Online Mode: Type and guess */
                  <form onSubmit={handleOnlineGuessSubmit} className="flex gap-2">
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
                )}
              </div>
            )}

            {/* REVEALED RESULT SCREEN */}
            {gameState === 'finished' && (
              <div className="p-6 rounded-2xl bg-slate-950/90 border border-slate-800 text-center space-y-4">
                {feedbackMessage && (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs font-extrabold">
                    {feedbackMessage}
                  </div>
                )}

                <div>
                  <span className="text-[10px] text-slate-400 uppercase tracking-widest block mb-1">Actual Movie Title</span>
                  <h3 className="text-3xl font-black font-serif-cinzel text-cyan-300">
                    {activeMovieObj?.title} ({activeMovieObj?.year})
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Directed by {activeMovieObj?.director}
                  </p>
                </div>

                <button
                  onClick={handleNextMovie}
                  className="w-full py-4 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-500 text-slate-950 font-black text-sm shadow-lg shadow-cyan-500/20 hover:brightness-110 transition active:scale-95"
                >
                  Explicit Next Movie ➔
                </button>
              </div>
            )}

          </div>

          {/* ONLINE LEADERBOARD */}
          {playMode === 'online' && roomState?.players && (
            <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
              <h4 className="font-bold text-cyan-400 uppercase tracking-wider mb-3 flex items-center justify-between">
                <span>🏆 Room Score Leaderboard</span>
                <span>{roomState.players.length} Players Connected</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {roomState.players.map((p, idx) => (
                  <div
                    key={p.player_id || idx}
                    className={`p-3 rounded-xl border flex items-center justify-between ${
                      p.player_id === playerId
                        ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-200 font-bold'
                        : 'bg-slate-900 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span>
                      {idx === 0 ? '👑 ' : `#${idx + 1} `}
                      {p.name} {p.player_id === roomState.room.hostId && '(Host)'}
                    </span>
                    <span className="font-mono text-cyan-300">{p.score} pts</span>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      )}
    </div>
  );
};
