# SentinelAI 5 | Graph detection under traffic shift

Open **SentinelAI.html** directly. It runs the bundled PyTorch model through a JavaScript implementation of its forward pass. No upload, account, Python installation or network connection is required for the standalone edition. The owner-private cloud edition serves the same dashboard and checks its own availability once per minute while open.

## Demo in 90 seconds

1. In **Graph**, compare the original forest, graph alone, TCP rule alone and revised combination. Look at the high scan recall and the bot misses together.
2. Select a snapshot. Export its predictions or use **Example CSV** and **Load minute** for your own data. Keep an entire minute together and use consistent numeric pseudonyms for hosts and ports. Protocol must preserve the IP protocol numbers. The browser supports up to 20,000 records and 10 MB.
3. In **Transfer**, compare the base model with target-specific threshold selection. Check the false alarm rate on UNSW-NB15.
4. Visit **Forest**, select Friday and inspect the earlier errors. Use **Threshold lab** to demonstrate why changing alert costs alone cannot fix poor ranking.
5. On Windows, run **Start.bat** and select **Python lab** → **Live traffic**. **Sensor.bat** supplies an offline packet demo. **Watch.bat** starts the optional local training watcher.

## Evidence and limits

| Friday replay, 703,198 flows | Attack F1 | False positive rate |
| --- | ---: | ---: |
| Original twelve-feature forest | 42.87% | 2.67% |
| Graph neural network | 61.15% | 0.49% |
| TCP diversity rule | 70.47% | 0.53% |
| First combination | 93.26% | 9.15% |
| Revised graph plus TCP rule | 98.85% | 1.02% |

The revised detector correctly flagged 286,492 attacks, missed 2,431, raised 4,216 false alarms and correctly cleared 410,059 benign flows. Precision was 98.55% and recall was 99.16%. The rule caught most port scans. The neural network alone detected 128,024 of 128,027 DDoS records but only 104 of 1,966 bot records.

**Friday was excluded from graph fitting and neural threshold calibration. Prior Friday results influenced model design and the revised rule.** This is a retrospective replay, not an untouched test or evidence of production performance. Inputs also changed. The original model classified one flow at a time. The new detector can use context from an entire completed minute. Observed variation across resampled 15-minute blocks gives an approximate 91.42–99.48% F1 range. That interval describes resampling inside one day and cannot predict the next network.

### Training and replay

- prepare.py downloads the pinned GeneratedLabelledFlows archive, verifies SHA-256, removes invalid records and uses the source timestamp minute. The exporter mixes minute and second precision. Hours below 7 are treated as afternoon. Local integer host identifiers only define relationships. Raw host identifiers never enter the learned numeric features.
- Each minute forms a bipartite graph. Flows connect a source node to a destination-service node. A learned edge encoder produces twelve-dimensional messages, and each node averages the adjacent messages. A second network combines both node means, each flow embedding and four count features. Counts measure source load, service load, port diversity per pair and repeated packet and byte patterns.
- Monday through Thursday supply 1,695,108 fitting and 432,322 validation records. Every fifth minute is used for validation. No graph crosses partitions. The training job uses a fixed seed, six passes, weighted binary cross-entropy and AdamW. A validation false positive limit of 1% selected a neural cutoff of 32%.
- The final policy also flags short TCP exchanges with at most three packets each way when a pair reaches 32 distinct destination ports in the minute. This rule alone flagged 4.79% of earlier benign records. Do not deploy it for blocking without independent validation.
- The original five-day forest, synthetic operations lab and separate five-feature transfer model answer different questions. See FOREST.md for their background. The previously labelled adaptation pilot is independent of graph training.

## Independent validation

The separate five-feature forest uses duration in microseconds, directional packets and directional byte totals. It trained on a sample of 150,000 earlier CICIDS2017 rows. A single validation cutoff of 52% transferred poorly. It reached 2.96% F1 on 1,048,575 rows from 21 February 2018 and produced zero positive predictions on 175,341 UNSW-NB15 rows. The latter mirror uses the filename test.csv. No claim is made about the canonical split.

A separate target-calibrated experiment reserved approximately a tenth of signatures for cutoff selection. Evaluation used remaining signatures. F1 became 86.66% on the CICIDS2018 subset and 81.98% on UNSW-NB15. UNSW false positives reached 87.26%, which makes the result operationally unacceptable. Calibration uses target labels and must be reported separately from transfer without adaptation. Exporters also differ in directional byte definitions.

A second independent trial used the frozen graph plus rule on 347,427 records from the 20 February 2018 capture. The initial eight 12 MiB segments at equal byte midpoints yielded 195,422 benign flows and a 15.44% false positive rate. Adding 36 MiB from each end brought attack coverage to 79,210 examples. The expanded sample returned 69.37% F1, 53.12% precision, 99.91% recall and 26.04% false positives. The GNN alone reached 69.77% F1. This deliberate expansion changes prevalence. Graph neighborhoods are incomplete because the test samples file segments. Neither result is a whole-day estimate.

Replay groups records by start minute using completed measurements. Long flows can extend beyond a window. This differs from a causal live classifier that only sees packets received by the cutoff. The packet sensor is a separate prototype with approximate feature extraction.

## Running locally

Use Python 3.12–3.14 and a virtual environment. The reference run used Python 3.14.7, PyTorch 2.13.0 CPU, pandas 3.0.1, NumPy 2.4.2 and scikit-learn 1.8.0. Run commands from the project folder.

```sh
python -m pip install -r requirements-full.txt
python sensor.py
python app.py
```

The default sensor processes 60 in-memory Scapy packets without transmitting anything. For an authorized local interface with a supported capture driver and existing permissions, run `python sensor.py --live --seconds 60`. Windows needs an appropriate capture driver such as Npcap. Capture is opt-in and non-promiscuous. Live capture was not verified on the build machine.

The packet path updates an approximate five-feature forest score for each IPv4 TCP/UDP packet and computes graph decisions when a minute closes. Partial flows and differences in packet size accounting limit direct comparison with CICFlowMeter. Packet updates are correlated. Alerted updates are not distinct attacks. The sensor keeps up to 20,000 flows per minute in memory and records overflow. Its JSON status contains aggregate counts and a score, with no addresses or packet payloads. No blocking or packet injection is implemented. The local dashboard also displays interface totals separately.

## Retraining and monitoring

Run `python prepare.py` once to prepare the reference pool. Use `python retrain.py --initial --reports` for a baseline trial or `python retrain.py --watch --reports` for the five-minute input watcher. Watch.bat installs dependencies and prepares the reference data when needed.

Place independently verified CSVs in data/reviewed. Use the first five headers from flows.csv and Label. Acceptable labels are BENIGN and ATTACK. Training waits for at least 100 new distinct measurements after removing overlaps with the validation and Friday pools. Keep files cumulative. Duplicate labels must agree. The watcher hashes the files to skip repeated inputs.

MLflow records the input digest, validation metrics, candidate forest and promotion decision under data/mlruns. The watcher updates the packet forest only if validation F1 improves by at least 0.001 and false positive rate stays at or below 1%. Accepted candidates go to data/active.json via atomic replacement. Restart the sensor to load a promoted model. The original forest remains bundled for recovery. Graph weights and the published benchmark are never silently replaced. Repeated use of the same validation set can bias model selection.

The reference MLflow history is summarized in tracking-results.json. The control run retrained the same model and retained the incumbent. Start.bat opens local monitoring under Python lab → Live traffic. The cloud page checks predictions against bundled references and the HTTPS response while the page is open. It does not receive packet data or run background training. Docker Compose covers the studio and local operations console. Run capture and training separately on the host.

## Reproduce

Reproduce.bat runs the full research pipeline. It downloads large datasets and requires several GB of free RAM and disk space. The archive deliberately omits datasets, working arrays, private traffic and credentials. Run the following in order for a manual reproduction.

```sh
python research.py
python adapt.py
python prepare.py
python graph_lab.py
python validate.py
python transfer.py
python calibration.py
python external_graph.py
python build.py
python retrain.py --reports --initial
python -m unittest
node verify.cjs
node validate_graph.cjs
```

The original forest and graph branches use separate pinned 2017 exports. Both retain 2,830,628 valid flows. The baseline confusion counts match on the Friday records. The reports contain full precision, independent test counts and model parameters. Numerical variation is possible across torch and BLAS builds.

## Sources

- [CICIDS2017](https://www.unb.ca/cic/datasets/ids-2017.html). I. Sharafaldin, A. H. Lashkari and A. A. Ghorbani, “Toward Generating a New Intrusion Detection Dataset and Intrusion Traffic Characterization,” ICISSP, 2018.
- [CSE-CIC-IDS2018](https://www.unb.ca/cic/datasets/ids-2018.html), Communications Security Establishment and the Canadian Institute for Cybersecurity.
- [UNSW-NB15](https://research.unsw.edu.au/projects/unsw-nb15-dataset). N. Moustafa and J. Slay, “UNSW-NB15: a comprehensive data set for network intrusion detection systems,” MilCIS, 2015.
- Immutable mirror revisions and SHA-256 checksums appear in prepare.py, research.py and external_graph.json.
