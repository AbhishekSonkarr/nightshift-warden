# NightShift Quality Warden

An autonomous team of AI agents built with **Omega** (Future AGI), **Tirion** (Sonar's coding agent), and **SonarQube Cloud** for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift).

Every night, NightShift Quality Warden monitors a repository's **SonarQube Cloud** findings, prioritizes bugs/vulnerabilities/code smells, drafts safe fixes with verification checks, checkpoints every task so it survives mid-run crashes (**pull-the-plug test**), and leaves a crisp **Morning Report** for when you wake up.

## Architecture (Planned)

1. **Scout Agent (Omega):** Polls SonarQube Cloud issues and Quality Gate status on a schedule, deduplicating against checkpointed state.
2. **Triage Agent (Omega):** Categorizes issues by severity/type/effort and builds a durable work queue.
3. **Fixer Agent (Omega + Tirion):** Prepares safe patches or remediation guidance, runs checks, and records outcomes.
4. **Reporter Agent (Omega):** Generates `reports/morning-report.md` with what was fixed, skipped, failed, and what needs human review.

## Setup

1. Clone the repository:
   ```bash
   git clone https://github.com/AbhishekSonkarr/nightshift-warden.git
   cd nightshift-warden
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure environment variables:
   ```bash
   cp .env.example .env
   # Fill in SONAR_TOKEN and model credentials locally (never commit .env)
   ```
4. Start the night shift:
   ```bash
   npm start
   ```

## Hackathon Artifacts

- **Run log (6+ hours):** `runs/night-shift.log`
- **Morning report:** `reports/morning-report.md`
- **Checkpoint state (crash-resume):** `state/checkpoint.json`
- **SonarQube Cloud:** `AbhishekSonkarr_nightshift-warden`

## License

[MIT](./LICENSE)
