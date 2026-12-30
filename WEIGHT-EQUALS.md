# A weight equal to the threshold is reachable

The unreachable check is `total weight < threshold`. Equal is enough. The single-point check also requires `threshold <= 1`, so a threshold of `2` never takes that label.

| Active threshold | Key weight | Wait weight | Finding |
| --- | --- | --- | --- |
| `2` | `2` | none | neither unreachable nor single-point |
| `2` | `1` | none | unreachable |
| `2` | `2` | `1` | not wait-gated |
| `2` | `1` | `1` | wait-gated |

One key of weight `2` meets a threshold of `2` and is not labeled a single point of failure. The wait does not matter once the key already meets the threshold. A key of weight `1` plus a wait of weight `1` is wait-gated, not unreachable, because the total is `2`.

This file does not call `updateauth`.
