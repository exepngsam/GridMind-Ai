# GRIDMIND AI — 3-Minute Judge Walkthrough

1. **Landing (`/` — 0:00–0:25)**
   - Point out the industrial-futurism visual system, `SIMULATED DEMO` badge, and deterministic safety indicator.
   - Select **Residential** (120 apartments, 30 AC ports @ 7.4 kW, 500 kVA -> 380 kW safe ceiling) or **IT Park** (3,000 employees, 90 AC + 10 DC, 1,500 kVA -> 1,140 kW safe ceiling) and click **Enter Control Room**.

2. **Overview (`/overview` — 0:25–0:55)**
   - Highlight the live KPI strip (Site Demand vs. Safe Limit, Transformer %, EVs / Active Ports, Renewable Share, BESS SOC, Cost & Carbon estimate).
   - Note that the 2D Single-Line Diagram, KPI cards, and Baseline vs. Optimized comparison table all read from the exact same Zustand store fed by `/ws/live`.

3. **Simulation Lab (`/simulation` — 0:55–1:40)**
   - Click **Sudden Arrivals (+30 EVs)**.
   - Show the backend-driven pipeline indicator (`Event -> Load rises -> Risk detected -> Optimizing -> Validating -> Applied`).
   - Confirm transformer utilization remains `<= 100%` of the safe import ceiling while infeasible/tight-window EVs are explicitly flagged with reasons.

4. **Digital Twin (`/twin` — 1:40–2:15)**
   - Inspect the 3D power infrastructure scene (instanced chargers, utilization ring around transformer, speed-proportional energy flow particles).
   - Toggle layers (`Power`, `Chargers`, `Renewables`, `Labels`) or switch to the **2D Diagram** fallback view and click a charger or transformer to inspect telemetry.

5. **Optimization Center & Copilot (`/optimization` -> `/copilot` — 2:15–3:00)**
   - In **Optimization Center**, show Peak Shaved (kW & %), Cost Savings (INR), Jain's Fairness Index, Binding Constraints, and `VALIDATOR APPROVED` audit status.
   - Open **Copilot**, click **"Why did EV-14 get delayed?"**, show the real tool citations (`get_overview`, `get_current_schedule`) and Operator-gated confirmation action.
