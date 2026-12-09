# Neighbor Playground

An interactive playground for the CS 6120 project *Lost in the Neighbor: Indonesian as a Hidden Pivot in LLM Translation*. It replays recorded results; no model runs in the browser.

- **RQ1 · Inside the layers.** Pick a language and a word. Each column is a layer of Gemma 4 E4B or Qwen2.5-7B, and each node is a small plot of every sampled word of that language at that layer: retrieval (nearest translation), logit lens, and the swap (patching) test. Press play to run the forward pass.
- **RQ2 · Mask a word.** Click a word of a NusaX test sentence to mask it and see Gemma's translation and chrF++ change, next to the corpus-level effect per word group.
- **RQ3 · Swap a sentiment word.** Switch the local sentiment word to its Indonesian or English equivalent and see the translation and its sentiment label, for Gemma 4 E4B and Qwen3-4B.

## Run

```
npm install
npm run dev        # http://localhost:5178
npm run build      # static site in dist/, works from any folder
```

## Data

`public/data/` is generated from the project repository's `results/` folder (expected next to this one, at `../CS6120_FinalProject`):

```
npm run data
```

`scripts/build_data.py` copies the RQ1 explorer export, reads RQ2's masked translations and RQ3's labelled translations, and computes sentence-level chrF++ for display only. The paper's statistics come from the project repository, not from this app.
