# SentinelAI | Network detection under distribution shift

**Open SentinelAI.html in Chrome or Edge.** No Python, server, account or internet connection is needed to inspect results or score a CSV. The complete HTML contains two fitted forests, benchmark summaries and 488 example decisions.

SentinelAI asks a practical question. What happens when the network changes after training? The same binary detection pipeline reaches 97.10% attack F1 on a grouped mixed-day split and 42.87% when trained on earlier days and tested on Friday. Comparing these tests exposes failures that a single aggregate score hides.

## A 90-second demo

1. In **Forest**, compare the forest with logistic regression and Extra Trees. Switch to **Friday holdout**. Only 433 of 158,930 port scans were flagged. A strong mixed-day score concealed a major weakness.
2. In **Investigate**, choose **Missed attack**. Inspect the features driving the score up or down and export the case. Tree path contributions add to the final score. Split order affects them.
3. In **Threshold lab**, move the cutoff and compare misses with false alarms. The weights are hypothetical and the benchmark remains locked.
4. In **Adaptation**, compare zero and 100 labels on a common evaluation set. Check which attack family improved.
5. In **Score CSV**, choose **Try 100 flows** or drop flows.csv. Switch the protocol to rescore the same data with another fitted model. Export the filtered results.

## Results

| Protocol | Test rows | Precision | Recall | Attack F1 | ROC-AUC |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mixed days, grouped by features | 402,897 | 96.02% | 98.20% | 97.10% | 0.9989 |
| Friday holdout | 703,198 | 88.11% | 28.33% | 42.87% | 0.8029 |
| Friday signatures absent on earlier days | 517,425 | 92.79% | 38.64% | 54.56% | 0.9360 |

CICIDS2017 contains labelled lab traffic. This analysis covered all eight machine-learning CSV files. The importer retained 2,830,628 of 2,830,743 flows. It required a label and twelve finite measurements between zero inclusive and 10¹² exclusive. Source and destination addresses, ports and timestamps are excluded. The optional Label column is used for evaluation only. The positive class is any recorded label other than BENIGN.

The primary comparison changes the training population, test population and attack families together. It cannot isolate time as the sole cause. Some families are very rare. See the per-family sample counts before drawing conclusions.

### Split and selection protocol

- Convert the twelve measurements to float32 and hash the vector with pandas. Mixed days use signature hash modulo 100. Buckets 0–69 train, 70–84 validate, 85–99 test. Repeated measurements stay together. Dependent sessions can still span partitions.
- Friday holdout uses buckets 0–79 for training and 80–99 for validation on Monday through Thursday. Test on all Friday flows. 185,773 Friday rows share a feature signature with the earlier pool. The third row above excludes those rows.
- Each protocol samples 150,000 training rows without replacement with seed 2028, using natural class frequencies. The remaining development rows outside the validation set are unused for fitting. The test sets are not downsampled. Each algorithm gets the lowest cutoff on a 1% grid from 1% through 100% with validation false positive rate at most 1%.
- Fit logistic regression on log1p-transformed standardized features, plus random forest and Extra Trees with 48 trees, a 160-leaf cap and at least three examples per leaf. The forest with the higher validation average precision is exported. Random forest won both comparisons. Scores are averages of leaf attack proportions and are not calibrated probabilities.
- The threshold lab uses exact counts at each percentage point. ROC and precision-recall curves are downsampled for plotting. Metrics use full test predictions. Thresholds explored on the test data require an independent evaluation before use.

### Exploratory adaptation

After observing Friday performance, we isolated 45,423 Friday rows by signature hash modulo ten equal to zero. Nested subsets of these rows simulate newly labelled examples with training weight 20. We refit the forest under a fixed 12% threshold and evaluate on the same 657,775 remaining Friday flows each time. This retrospective simulation used one seed. A prospective trial would require fresh traffic.

| Additional labels | Attack F1 | Recall | False positive rate |
| ---: | ---: | ---: | ---: |
| 0 | 40.97% | 26.72% | 2.67% |
| 100 | 57.82% | 41.52% | 1.50% |
| 500 | 58.15% | 41.86% | 1.51% |
| 2,500 | 58.70% | 42.39% | 1.47% |

With 100 additional labels, DDoS detections rose from 73,277 to 113,794 of 115,152. Port scan detections fell slightly from 394 to 388 of 158,794. A sensible follow-up would test new aggregation features on a separate collection. The pilot models are experiment results only. Browser scoring uses the two original forests.

## Running the additional Python lab

Windows users can double-click **Start.bat**, then choose Python lab. For manual setup, use Python 3.12–3.14 in a virtual environment and run the following.

```sh
python -m pip install -r requirements.txt
python app.py
```

- The server starts on loopback. Its separate six-feature synthetic window simulation supports exact empirical SHAP, random forest retraining, a neural autoencoder, drift checks and a persistent SQLite review queue. Use sample.csv as its separate input template.
- Live RX/TX volume monitoring reads interface counters on Windows and Linux. Volume spikes are not attack predictions. The throughput panel uses counters. Optional packet analysis runs separately.
- The optional Train-CIC.bat path builds a legacy six-feature random-split benchmark. Keep its metrics separate from the twelve-feature studio. Use Reproduce.bat for the full research pipeline.
- Studio notes live in browser memory until reload. Download a JSON case to retain them. Reviewed Python lab feature vectors and notes persist in data/reviews.sqlite without encryption. Keep the server local, use trusted inputs and avoid sensitive records.
- Docker Compose is configured for loopback. Run `docker compose up --build` and open http://127.0.0.1:8080. The container sees its own network namespace. This is a single-user research tool.

## Reproduce the results

The model bundle is included. Regeneration requires several GB of free RAM and the original archive. The training script downloads a pinned public mirror and checks SHA-256. Place MachineLearningCSV.zip beside research.py to use the matching archive offline. Original raw data is excluded from the distribution.

```sh
python -m pip install -r requirements-research.txt
python research.py
python adapt.py
python build.py
python -m unittest
node verify.cjs
```

The build uses the Python standard library. Node is needed only for the browser engine checks. Run all commands from the extracted project folder. The reference run used Python 3.14.7, NumPy 2.4.2, pandas 3.0.1 and scikit-learn 1.8.0. Different platforms may introduce small numeric differences.

| Component | Purpose |
| --- | --- |
| research.py and adapt.py | Prepare splits, train, evaluate and export the experiment |
| evidence.json | Portable tree arrays, validation and test metrics, per-family counts and example flows |
| engine.js and verify.cjs | Browser inference and Python parity tests |
| studio.html, studio.css, studio.js and build.py | Generate the self-contained SentinelAI.html |
| app.py, model.py, insights.py and meter.py | Optional Python operations lab |
| flows.csv | 100 labelled example holdout rows for the browser studio |
| sample.csv | Separate simulated five-minute windows for the Python lab |

## Dataset credit

Iman Sharafaldin, Arash Habibi Lashkari and Ali A. Ghorbani. “Toward Generating a New Intrusion Detection Dataset and Intrusion Traffic Characterization.” ICISSP, 2018. [Canadian Institute for Cybersecurity, University of New Brunswick](https://www.unb.ca/cic/datasets/ids-2017.html) · [Pinned archive mirror](https://huggingface.co/datasets/bencorn/CICIDS2017/tree/811c007f08d693a8a8b4226c197c138391806ce6/csvs).

Archive SHA-256 `c3f26274b36c837ccf28ffd2dbf4582941c30b3ee70a635c6e5b2f87c4727928`.

