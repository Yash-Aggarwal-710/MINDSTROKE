# DoodleNet

The model parameters and class labels come from the MIT-licensed ml5.js
[DoodleNet distribution](https://github.com/ml5js/ml5-data-and-models/tree/main/models/doodlenet),
trained by Yining Shi on Google's Quick, Draw! sketches. The included license
covers the upstream distribution. The parameters preserve tensor order and use
signed 16-bit integers with a separate scale for each tensor. The Worker runs
the network locally on submitted sketches.
