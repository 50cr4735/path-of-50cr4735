# Technical details

Back to the [main page](../README.md).

- [How lessons are made](#lessons)
- [Working with your own chat](#chat)
- [Voices](#voices)
- [Where data is kept](#data)
- [Building it yourself](#build)
- [Layout of the repository](#layout)
- [Publishing a version](#release)
- [Licenses](#licenses)

## <a id="lessons"></a>How lessons are made

The model writes the animation of the lesson video and the game as small programs. The drawing kit they use ships with the
app, so nothing else has to be installed.

- A program runs in a locked area without access to files or the internet.
- It is tried out from start to finish first. If it fails, the model gets up to two chances to repair it. After that the
  built-in scenes and games are used, so a lesson is never left unfinished.
- Scenes with depth are drawn with Three.js. Places are built by the kit itself: sky and clouds, land, water, plants,
  people, animals, buildings, rooms, weather, and a camera that films in shots. Nothing is downloaded for them.
- **Settings → Graphics** decides how finely they are drawn. *Simple* leaves out grass and fine detail, *Standard* has both,
  and *Advanced* adds the film lens, soft focus, light shafts and moving clouds. The program stays the same, so a
  finished video can be drawn again at another level without using any AI. A game goes down a level by itself when the
  computer cannot keep up.
- A single video can also be a **short film**, told in such places with people and shots.
- This uses more AI. Turning off the setting for animations and games made for each lesson falls back to the built-in
  ones. With Ollama the setting is off by default.
- Long videos are written part by part and joined. Drawing a film takes about as long as the film lasts.

With **Stick to the source only**, the path is divided along the document. Each set of notes is compared with the source:
what is missing is added, what is not in the source is removed.

## <a id="chat"></a>Working with your own chat

1. Press **Copy the text**.
2. Paste it into the chat of the AI you use and send it.
3. Copy the answer, go back to the app and press **Paste the answer**.

- The plan of a path takes one round, and so does each step: notes, film, game, quiz and task arrive in one answer.
  Checking a task is a separate round, because you have to do the task first.
- A single video of 10 minutes or more takes two rounds.
- The text for a step is long. If it does not fit into the chat box, **Get it as a file** saves it as `request.txt`. If the
  chat answers with a file, drop that file onto the window.
- If a film or a game does not work, a short correction is requested. If you skip it, the built-in ones are used.
- If an answer is cut off or broken, the good parts are kept and a short text is prepared for the rest.
- **Later** keeps the request waiting. If you close the app, it is prepared again when you open the step.
- The second check of the notes against the source is not done in this mode. The chat is asked to compare them itself
  before it answers.

## <a id="voices"></a>Voices

Turkish lessons are read by eight Yazgı voices, four male and four female, which come with the app and need neither the
internet nor a key. Other languages use the voices installed in Windows, or Gemini if there is a Gemini key. Without either,
the video gets subtitles and music. A missing Windows voice can be installed from the settings.

In language lessons the explanation is read in the language of the lesson and the foreign words in a voice of their own
language. If that voice is missing, Gemini reads the whole lesson when the voice is set to automatic and there is a key;
otherwise the step offers to install the missing voice.

## <a id="data"></a>Where data is kept

- Everything is stored in `%APPDATA%\com.pathof50cr4735.pos`.
- API keys are kept in the Windows Credential Manager.
- If the environment variable `POS_DATA_DIR` is set, data goes to that folder instead, so that trials do not mix with real
  journeys.

## <a id="build"></a>Building it yourself

The repository uses Git's SHA-256 object format; cloning needs Git 2.30 or newer.

You need Rust (MSVC), the Visual Studio C++ build tools and the Tauri command (`cargo install tauri-cli --locked`). Node.js is
not needed; the interface is plain HTML, CSS and JavaScript.

```powershell
cargo tauri dev            # in src-tauri: opens the development version
cargo test --lib           # tests
cargo clippy --all-targets # lints
```

`additionalBrowserArgs` in `tauri.conf.json` stops a faulty program written by the AI from filling the memory: it is limited
to 1 GB. The first two options are the defaults of wry and have to be compared when wry is updated.

## <a id="layout"></a>Layout of the repository

```
src-tauri/src/      core (Rust)
  ai/               model providers, requests and the demo lesson
  ai/studio/        guides and examples for writing films and games
  jobs.rs           the jobs that prepare paths and steps
  rehearsal.rs      trying out the written programs
  pdf.rs, lesson.typ  typesetting the notes (Typst)
  tts.rs, narration.rs, video.rs, mp4.rs  narration and the video file
  turkish.rs, reading.rs  the built-in Turkish voices and how text is read aloud
  quiz.rs           checking questions and scoring
  terms.rs          the term list and its quiz
  pictures.rs       checking and preparing the pictures of the PDF
  game.rs           checking the contents of games
  source.rs         sticking to the source: dividing documents and checking notes
src-tauri/demo/     texts, films and games of the demo lessons
src-tauri/yazgi/    the Yazgı voices
src-tauri/okur/     the text part of Okur: reading numbers, dates and abbreviations
ui/js/screens/      screens
ui/js/lab/          drawing kit that runs the written programs in a locked area
ui/js/vendor/       Three.js, loaded only for programs that use it
ui/js/games/        the screen for written games and the three built-in games
ui/js/video/        built-in video scenes, music and encoding
ui/i18n/            texts in five languages
scripts/            scripts for keys, signing and publishing
```

Parts that only exist on Windows, such as its voices, are kept apart in the core, so that the versions for Linux and Android
can be built from the same code.

## <a id="release"></a>Publishing a version

There are two signatures: one for the installer (Authenticode, self-signed) and one for updates. The keys are not in the
repository. They are kept on the developer's computer in `%USERPROFILE%\.tauri` and are created once with `scripts\keys.ps1`.

1. Raise `version` in `src-tauri\Cargo.toml`.
2. Build and sign with `powershell -ExecutionPolicy Bypass -File scripts\release.ps1 -Notes "What changed in this version"`.
   The files are placed in `dist\v<version>`.
3. Try the installer, then commit the changes and push them to `main`.
4. Publish with `powershell -ExecutionPolicy Bypass -File scripts\publish.ps1`. It pushes the tag and the signed files with Git,
   and [GitHub Actions](../.github/workflows/release.yml) opens the release.

The app reads `latest.json` of the newest release to find updates. If the update key is lost, installed apps can never be
updated again, so keep a backup.

## <a id="licenses"></a>Licenses

The code is released under the [MIT License](../LICENSE). The app is built on [Tauri](https://tauri.app) and
[Typst](https://typst.app). The [Libertinus](https://github.com/alerque/libertinus) fonts are distributed under their own
license ([SIL Open Font License](../ui/assets/fonts/LICENSE-Libertinus.txt)). Three-dimensional scenes are drawn by
[Three.js](https://threejs.org) 0.188.0 ([MIT](../ui/js/vendor/three/LICENSE)), whose files are unmodified.

The Turkish voices are [Yazgı-TTS-1](https://huggingface.co/erkamk/yazgi-tts-1), © 2026 Erkam Kavak,
[Apache 2.0](../src-tauri/yazgi/LICENSE). They are synthetic voices. The model was ported from PyTorch to Rust and its weights
were reduced to 8 bits. The recordings it was trained on (Alania, YODAS2, Common Voice, MediaSpeech, FLEURS) and their licenses
are listed in [NOTICE](../src-tauri/yazgi/NOTICE); the owners of the YODAS2 videos are in the model's
[ATTRIBUTION.md](https://huggingface.co/erkamk/yazgi-tts-1/blob/main/ATTRIBUTION.md).

How numbers and dates are read aloud is worked out by the text part of [Okur](https://huggingface.co/ahakan/okur-tts),
© 2026 Ahmet Hakan Beşel, [Apache 2.0](../src-tauri/okur/LICENSE). The voice of Okur is no longer used.
