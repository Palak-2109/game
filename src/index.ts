import { DurableObject } from "cloudflare:workers";
import { Hono } from "hono";

// Server-side movie database (3-4 high quality starter items as requested)
const MOVIES_DATABASE = [
  {
    id: "m1",
    title: "INCEPTION",
    year: 2010,
    category: "Sci-Fi & Thriller",
    director: "Christopher Nolan",
    hints: [
      "A thief who steals corporate secrets through the use of dream-sharing technology is given the inverse task of planting an idea.",
      "Key elements: Spinning top totem, multi-layered dreams, elevator inside memories, gravity-defying hotel hallway fight.",
      "Starring Leonardo DiCaprio, Joseph Gordon-Levitt, and Marion Cotillard."
    ],
    vowelless: "N C P T N",
    vowelsRemovedDisplay: "N C P T N",
    quoteHint: "You mustn't be afraid to dream a little bigger, darling.",
    difficulty: "Medium"
  },
  {
    id: "m2",
    title: "THE GODFATHER",
    year: 1972,
    category: "Classics & Drama",
    director: "Francis Ford Coppola",
    hints: [
      "The aging patriarch of an organized crime dynasty transfers control of his clandestine empire to his reluctant youngest son.",
      "Key elements: Horse head in bed, cannoli quote, orange peels as omen of death, Sicilian wedding.",
      "Starring Marlon Brando, Al Pacino, and James Caan."
    ],
    vowelless: "TH G DF TH R",
    vowelsRemovedDisplay: "TH  G D F TH R",
    quoteHint: "I'm gonna make him an offer he can't refuse.",
    difficulty: "Hard"
  },
  {
    id: "m3",
    title: "INTERSTELLAR",
    year: 2014,
    category: "Sci-Fi & Thriller",
    director: "Christopher Nolan",
    hints: [
      "When Earth becomes uninhabitable, a team of ex-NASA pilots travels through a wormhole near Saturn in search of a new home for humanity.",
      "Key elements: TARS robot, Gargantua black hole, time dilation on water planet, tesseract bookshelf.",
      "Starring Matthew McConaughey, Anne Hathaway, and Jessica Chastain."
    ],
    vowelless: "NT R ST LL R",
    vowelsRemovedDisplay: "NT R ST LL R",
    quoteHint: "Love is the one thing we're capable of perceiving that transcends dimensions of time and space.",
    difficulty: "Medium"
  },
  {
    id: "m4",
    title: "PULP FICTION",
    year: 1994,
    category: "Classics & Drama",
    director: "Quentin Tarantino",
    hints: [
      "The lives of two mob hitmen, a boxer, a gangster and his wife, and a pair of diner bandits intertw in four tales of violence and redemption.",
      "Key elements: Glowing mysterious briefcase, Jack Rabbit Slim's twist contest, adrenaline shot to heart, Ezekiel 25:17 passage.",
      "Starring John Travolta, Samuel L. Jackson, and Uma Thurman."
    ],
    vowelless: "P LP F CT N",
    vowelsRemovedDisplay: "P LP  F CT N",
    quoteHint: "Royale with Cheese.",
    difficulty: "Easy"
  }
];

export class App extends DurableObject {
  private app = new Hono();
  private initialized = false;

  private initDatabase() {
    if (this.initialized) return;
    
    // Create tables for session, game stats, and high scores
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        session_id TEXT PRIMARY KEY,
        created_at INTEGER,
        last_active INTEGER,
        total_score INTEGER DEFAULT 0,
        games_played INTEGER DEFAULT 0,
        current_streak INTEGER DEFAULT 0,
        best_streak INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS game_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        game_id TEXT,
        movie_title TEXT,
        time_taken INTEGER,
        score INTEGER,
        won INTEGER,
        played_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        host_id TEXT,
        host_name TEXT,
        game_id TEXT,
        category TEXT,
        timer_duration INTEGER,
        current_movie_index INTEGER DEFAULT 0,
        movie_ids_json TEXT,
        status TEXT DEFAULT 'playing',
        round_started_at INTEGER,
        winner_name TEXT,
        created_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS room_players (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_code TEXT,
        player_id TEXT,
        name TEXT,
        score INTEGER DEFAULT 0,
        joined_at INTEGER
      );
    `);
    
    this.initialized = true;
  }

  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
    super(ctx, env);
    this.setupRoutes();
  }

  private setupRoutes() {
    // Health check
    this.app.get("/api/health", (c) => {
      return c.json({ status: "ok", service: "CineGuess Engine", time: new Date().toISOString() });
    });

    // Get movie database
    this.app.get("/api/movies", (c) => {
      const category = c.req.query("category");
      let list = MOVIES_DATABASE;
      if (category && category !== "ALL") {
        list = list.filter((m) => m.category.toLowerCase().includes(category.toLowerCase()));
      }
      return c.json({ ok: true, movies: list });
    });

    // Initialize or refresh Session
    this.app.post("/api/session/init", async (c) => {
      this.initDatabase();
      const body = await c.req.json().catch(() => ({})) as { sessionId?: string };
      let sessionId = body.sessionId;
      
      const now = Date.now();
      if (!sessionId) {
        sessionId = "sess_" + Math.random().toString(36).substring(2, 10) + "_" + now.toString(36);
        this.ctx.storage.sql.exec(
          `INSERT INTO user_sessions (session_id, created_at, last_active) VALUES (?, ?, ?)`,
          sessionId, now, now
        );
      } else {
        const rows = this.ctx.storage.sql.exec(
          `SELECT * FROM user_sessions WHERE session_id = ?`,
          sessionId
        ).toArray();

        if (rows.length === 0) {
          this.ctx.storage.sql.exec(
            `INSERT INTO user_sessions (session_id, created_at, last_active) VALUES (?, ?, ?)`,
            sessionId, now, now
          );
        } else {
          this.ctx.storage.sql.exec(
            `UPDATE user_sessions SET last_active = ? WHERE session_id = ?`,
            now, sessionId
          );
        }
      }

      const session = this.ctx.storage.sql.exec(
        `SELECT * FROM user_sessions WHERE session_id = ?`,
        sessionId
      ).one();

      return c.json({ ok: true, session });
    });

    // Submit Game Result
    this.app.post("/api/stats/submit", async (c) => {
      this.initDatabase();
      const body = await c.req.json() as {
        sessionId: string;
        gameId: string;
        movieTitle: string;
        timeTaken: number;
        score: number;
        won: boolean;
      };

      const { sessionId, gameId, movieTitle, timeTaken, score, won } = body;
      const now = Date.now();

      // Log game
      this.ctx.storage.sql.exec(
        `INSERT INTO game_logs (session_id, game_id, movie_title, time_taken, score, won, played_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        sessionId || "anonymous", gameId, movieTitle, timeTaken, score, won ? 1 : 0, now
      );

      // Update session stats if valid session
      if (sessionId) {
        const sessRows = this.ctx.storage.sql.exec(
          `SELECT * FROM user_sessions WHERE session_id = ?`,
          sessionId
        ).toArray();

        if (sessRows.length > 0) {
          const s = sessRows[0] as {
            total_score: number;
            games_played: number;
            current_streak: number;
            best_streak: number;
          };

          const newTotalScore = s.total_score + (score || 0);
          const newGamesPlayed = s.games_played + 1;
          const newCurrentStreak = won ? s.current_streak + 1 : 0;
          const newBestStreak = Math.max(s.best_streak, newCurrentStreak);

          this.ctx.storage.sql.exec(
            `UPDATE user_sessions SET
             total_score = ?,
             games_played = ?,
             current_streak = ?,
             best_streak = ?,
             last_active = ?
             WHERE session_id = ?`,
            newTotalScore, newGamesPlayed, newCurrentStreak, newBestStreak, now, sessionId
          );
        }
      }

      return c.json({ ok: true, message: "Game stats recorded successfully" });
    });

    // Create Multiplayer Room
    this.app.post("/api/room/create", async (c) => {
      this.initDatabase();
      const body = await c.req.json() as {
        hostName: string;
        playerId: string;
        gameId: string;
        category?: string;
        timerDuration?: number;
      };

      const code = Math.random().toString(36).substring(2, 7).toUpperCase();
      const now = Date.now();
      let movies = MOVIES_DATABASE;
      if (body.category && body.category !== "ALL") {
        movies = movies.filter((m) => m.category.toLowerCase().includes(body.category!.toLowerCase()));
      }
      const movieIds = movies.map((m) => m.id);

      this.ctx.storage.sql.exec(
        `INSERT INTO rooms (code, host_id, host_name, game_id, category, timer_duration, current_movie_index, movie_ids_json, status, round_started_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'playing', ?, ?)`,
        code, body.playerId, body.hostName || "Host", body.gameId || "cinehint", body.category || "ALL", body.timerDuration || 30, JSON.stringify(movieIds), now, now
      );

      this.ctx.storage.sql.exec(
        `INSERT INTO room_players (room_code, player_id, name, score, joined_at) VALUES (?, ?, ?, 0, ?)`,
        code, body.playerId, body.hostName || "Host", now
      );

      return c.json({ ok: true, roomCode: code, message: "Room created successfully" });
    });

    // Join Multiplayer Room
    this.app.post("/api/room/join", async (c) => {
      this.initDatabase();
      const body = await c.req.json() as {
        roomCode: string;
        playerName: string;
        playerId: string;
      };

      const code = (body.roomCode || "").toUpperCase().trim();
      const roomRows = this.ctx.storage.sql.exec(`SELECT * FROM rooms WHERE code = ?`, code).toArray();
      if (roomRows.length === 0) {
        return c.json({ ok: false, error: "Room not found. Check the code and try again." }, 404);
      }

      const existingPlayer = this.ctx.storage.sql.exec(
        `SELECT * FROM room_players WHERE room_code = ? AND player_id = ?`,
        code, body.playerId
      ).toArray();

      if (existingPlayer.length === 0) {
        this.ctx.storage.sql.exec(
          `INSERT INTO room_players (room_code, player_id, name, score, joined_at) VALUES (?, ?, ?, 0, ?)`,
          code, body.playerId, body.playerName || "Player", Date.now()
        );
      } else {
        this.ctx.storage.sql.exec(
          `UPDATE room_players SET name = ? WHERE room_code = ? AND player_id = ?`,
          body.playerName || "Player", code, body.playerId
        );
      }

      return c.json({ ok: true, roomCode: code });
    });

    // Get Multiplayer Room State
    this.app.get("/api/room/state", (c) => {
      this.initDatabase();
      const code = (c.req.query("code") || "").toUpperCase().trim();
      const roomRows = this.ctx.storage.sql.exec(`SELECT * FROM rooms WHERE code = ?`, code).toArray();
      if (roomRows.length === 0) {
        return c.json({ ok: false, error: "Room not found" }, 404);
      }

      const room = roomRows[0] as {
        code: string;
        host_id: string;
        host_name: string;
        game_id: string;
        category: string;
        timer_duration: number;
        current_movie_index: number;
        movie_ids_json: string;
        status: string;
        round_started_at: number;
        winner_name: string;
      };

      const players = this.ctx.storage.sql.exec(
        `SELECT player_id, name, score FROM room_players WHERE room_code = ? ORDER BY score DESC`,
        code
      ).toArray();

      const movieIds = JSON.parse(room.movie_ids_json || "[]") as string[];
      const currentMovieId = movieIds[room.current_movie_index % movieIds.length];
      const movie = MOVIES_DATABASE.find((m) => m.id === currentMovieId) || MOVIES_DATABASE[0];

      // Calculate elapsed time
      const elapsed = Math.floor((Date.now() - (room.round_started_at || Date.now())) / 1000);
      const timeLeft = Math.max(0, room.timer_duration - elapsed);

      // Auto-reveal if timer expired
      let status = room.status;
      if (timeLeft === 0 && status === "playing") {
        status = "revealed";
        this.ctx.storage.sql.exec(`UPDATE rooms SET status = 'revealed' WHERE code = ?`, code);
      }

      return c.json({
        ok: true,
        room: {
          code: room.code,
          hostId: room.host_id,
          hostName: room.host_name,
          gameId: room.game_id,
          category: room.category,
          timerDuration: room.timer_duration,
          currentMovieIndex: room.current_movie_index,
          totalMovies: movieIds.length,
          status,
          timeLeft,
          winnerName: room.winner_name || null,
        },
        movie: {
          id: movie.id,
          category: movie.category,
          director: movie.director,
          year: movie.year,
          hints: movie.hints,
          quoteHint: movie.quoteHint,
          vowelless: movie.vowelless,
          vowelsRemovedDisplay: movie.vowelsRemovedDisplay,
          // Only send full title if status is revealed or answered
          title: status === "revealed" ? movie.title : undefined,
        },
        players
      });
    });

    // Submit Guess in Online Room
    this.app.post("/api/room/guess", async (c) => {
      this.initDatabase();
      const body = await c.req.json() as {
        roomCode: string;
        playerId: string;
        playerName: string;
        guess: string;
      };

      const code = (body.roomCode || "").toUpperCase().trim();
      const roomRows = this.ctx.storage.sql.exec(`SELECT * FROM rooms WHERE code = ?`, code).toArray();
      if (roomRows.length === 0) return c.json({ ok: false, error: "Room not found" }, 404);

      const room = roomRows[0] as {
        code: string;
        current_movie_index: number;
        movie_ids_json: string;
        status: string;
        timer_duration: number;
        round_started_at: number;
      };

      if (room.status === "revealed") {
        return c.json({ ok: true, correct: false, message: "Round already ended" });
      }

      const movieIds = JSON.parse(room.movie_ids_json || "[]") as string[];
      const currentMovieId = movieIds[room.current_movie_index % movieIds.length];
      const movie = MOVIES_DATABASE.find((m) => m.id === currentMovieId) || MOVIES_DATABASE[0];

      const userGuess = (body.guess || "").trim().toLowerCase();
      const actualTitle = movie.title.toLowerCase();

      if (userGuess === actualTitle) {
        // Calculate speed points: Base 100 + bonus time left * 5
        const elapsed = Math.floor((Date.now() - room.round_started_at) / 1000);
        const timeLeft = Math.max(0, room.timer_duration - elapsed);
        const points = 100 + (timeLeft * 5);

        // Update player score & set room status to revealed with winner
        this.ctx.storage.sql.exec(
          `UPDATE room_players SET score = score + ? WHERE room_code = ? AND player_id = ?`,
          points, code, body.playerId
        );
        this.ctx.storage.sql.exec(
          `UPDATE rooms SET status = 'revealed', winner_name = ? WHERE code = ?`,
          body.playerName || "Player", code
        );

        return c.json({ ok: true, correct: true, pointsGained: points, winnerName: body.playerName, title: movie.title });
      }

      return c.json({ ok: true, correct: false, message: "Incorrect guess, try again!" });
    });

    // Advance to Next Movie in Room
    this.app.post("/api/room/next", async (c) => {
      this.initDatabase();
      const body = await c.req.json() as { roomCode: string; playerId: string };
      const code = (body.roomCode || "").toUpperCase().trim();

      const roomRows = this.ctx.storage.sql.exec(`SELECT * FROM rooms WHERE code = ?`, code).toArray();
      if (roomRows.length === 0) return c.json({ ok: false, error: "Room not found" }, 404);

      const room = roomRows[0] as { current_movie_index: number; movie_ids_json: string };
      const movieIds = JSON.parse(room.movie_ids_json || "[]") as string[];
      const nextIndex = (room.current_movie_index + 1) % movieIds.length;

      this.ctx.storage.sql.exec(
        `UPDATE rooms SET current_movie_index = ?, status = 'playing', winner_name = NULL, round_started_at = ? WHERE code = ?`,
        nextIndex, Date.now(), code
      );

      return c.json({ ok: true, nextIndex });
    });

    // Get Leaderboard & Stats summary
    this.app.get("/api/leaderboard", (c) => {
      this.initDatabase();
      const topSessions = this.ctx.storage.sql.exec(
        `SELECT session_id, total_score, games_played, best_streak FROM user_sessions ORDER BY total_score DESC LIMIT 10`
      ).toArray();

      const recentGames = this.ctx.storage.sql.exec(
        `SELECT game_id, movie_title, score, won, played_at FROM game_logs ORDER BY played_at DESC LIMIT 5`
      ).toArray();

      return c.json({ ok: true, topSessions, recentGames });
    });
  }

  async fetch(request: Request): Promise<Response> {
    return this.app.fetch(request);
  }
}
