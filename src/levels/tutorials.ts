import { parseAsciiLevel } from '../core/parser';
import { LevelData } from '../core/types';

export interface TutorialStage extends LevelData {
  readonly badge: string;
  readonly tip: string;
}

export const TUTORIAL_STAGES: readonly TutorialStage[] = [
  {
    ...parseAsciiLevel(
      `
#######
#     #
#@ $ .#
#     #
#######
`,
      {
        id: 'TUT-1',
        name: '1. 押して転送しよう',
        description: 'ゼリーを押して点線の「転送ポイント」にすっぽり入れると自動で転送されます。',
      },
    ),
    badge: 'STEP 1 / 6',
    tip: '矢印キー / WASD、またはスワイプ・十字ボタンで移動。ゼリーは押すだけで引っ張れません。',
  },
  {
    ...parseAsciiLevel(
      `
########
#     .#
#  #   #
#  $$  #
#   @  #
#      #
########
`,
      {
        id: 'TUT-2',
        name: '2. 壁でゼリーを切ろう',
        description: '大きいゼリーはそのまま入りません。硬い壁に引っ掛けて押すとスパッと切れます！',
      },
    ),
    badge: 'STEP 2 / 6',
    tip: '右のマスを下から上に押すと壁でちぎれて顔が2つに分かれます。1つずつ右上の転送ポイントへ！',
  },
  {
    ...parseAsciiLevel(
      `
#######
# #1  #
#  22 #
#  @  #
#  .. #
#  .. #
#######
`,
      {
        id: 'TUT-3',
        name: '3. 同じ色をくっつけよう',
        description: '角に挟まったゼリーは押せません。同色ゼリーを押し当てて合体させると一緒に引き出せます！',
        jellyChars: { '1': 'pink', '2': 'pink' },
      },
    ),
    badge: 'STEP 3 / 6',
    tip: '下の横長ゼリーを上に押し当てて合体 → 右上から下に押すと角のゼリーごと引き出せます！',
  },
  {
    ...parseAsciiLevel(
      `
########
#     .#
#  #   #
#  B   #
#  AA  #
#   @  #
#      #
########
`,
      {
        id: 'TUT-4',
        name: '4. ゼリー同士では切れない',
        description: 'ゼリーは硬い壁でしか切れません！違う色のゼリーに引っ掛かると全体が止まります。',
      },
    ),
    badge: 'STEP 4 / 6',
    tip: 'まずみずいろゼリーを右へどかしてから、壁を使ってピンクを切って転送しよう！',
  },
  {
    ...parseAsciiLevel(
      `
########
#     c#
#      #
# @B p #
#  A   #
#      #
########
`,
      {
        id: 'TUT-5',
        name: '5. 色つき転送ポイント',
        description: '色つきの転送ポイントは同じ色のゼリー専用。違う色のゼリーは素通りできます。',
      },
    ),
    badge: 'STEP 5 / 6',
    tip: 'みずいろはピンクの転送ポイントをそのまま通過できます。それぞれの色の場所へ運ぼう！',
  },
  {
    ...parseAsciiLevel(
      `
#########
#  #..  #
#   ~   #
#@12#   #
#       #
#########
`,
      {
        id: 'TUT-6',
        name: '6. 谷を橋わたししよう',
        description: '濃い紫の「谷」はプレイヤーが通れず、ゼリー全体が乗ると落ちてしまいます。1マスでも床に触れていれば落ちません！',
        jellyChars: { '1': 'pink', '2': 'pink' },
      },
    ),
    badge: 'STEP 6 / 6',
    tip: '2つのゼリーを壁で合体させて棒状にしてから、谷の上へ押し出して下から回り込んで押し上げよう！',
  },
];
