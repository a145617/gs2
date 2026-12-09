# デバッグ・テスト用の写真素材

デバッグモードと自動テストで使う画像は、すべてこの100枚の写真から作っています（プログラムで描いた画像は使いません）。
すべて [Unsplash](https://unsplash.com) から、[Unsplash License](https://unsplash.com/license) の写真を1枚ずつダウンロードし、
長辺1280pxの WebP に縮小したものです（Unsplash+ の写真は含みません）。

## 使っているところ

- デバッグモードのダミー投稿（今日のお題に合う写真を優先。キャプションに撮影者名を表示）
- イベントのマスを埋める写真（マスの色に近い写真）
- テスト用ユーザーのアイコン
- 疑似カメラの映像（写真をゆっくり動かしたもの。イベントでは担当の色に近い写真）
- サンプルのRAW（DNG）: #16「湖の朝」をリニアRGBの DNG に変換したもの（撮影情報は RAW 現像の画面の確認用の値）
- デザインの見本（`/design` のすりガラスの背景、`public/samples/sunset-sea.jpg`）: #3「海に沈む夕日」
- 自動テストで投稿する写真（`e2e/fixtures/photo.jpg`: #1「夏の入道雲」、`red.jpg`: #24「赤の中の一輪」、`sample.dng`、
  `tests/support/factories.ts`、自己診断）

Unsplash License では撮影者の表記は必須ではありませんが、感謝を込めて記載します。

> テスト・動作確認用のデータです。一般の利用者に向けたコンテンツとしては使いません。

## 写真の一覧

| # | タイトル | 撮影者 | 写真 |
| --- | --- | --- | --- |
| 1 | 夏の入道雲 | engin akyurt | https://unsplash.com/photos/gJILnne_HFg |
| 2 | ひとつだけの雲 | Giorgio Trovato | https://unsplash.com/photos/3G6lrohVGR4 |
| 3 | 海に沈む夕日 | Sebastien Gabriel | https://unsplash.com/photos/-IMlv9Jlb24 |
| 4 | 薄紅の空 | Alisa Zheng | https://unsplash.com/photos/KpPtm8vTyjA |
| 5 | 赤い夕日 | Jason Mavrommatis | https://unsplash.com/photos/GPPAjJicemU |
| 6 | 窓の雨粒 | Nick Nice | https://unsplash.com/photos/ve-R7PCjJDk |
| 7 | 雨の日の緑 | Liana S | https://unsplash.com/photos/iBTHPBoGa10 |
| 8 | 雨の日の傘 | Erik Witsoe | https://unsplash.com/photos/mODxn7mOzms |
| 9 | 光の川 | Zac Ong | https://unsplash.com/photos/JHN1-mpgXjo |
| 10 | 満天の星 | Olena Bohovyk | https://unsplash.com/photos/Cq5NaI0yKBE |
| 11 | 水平線 | Matt Hardy | https://unsplash.com/photos/6ArTTluciuA |
| 12 | 波のかたち | William Veitch | https://unsplash.com/photos/bFXSxCJhzY0 |
| 13 | 砕ける波 | Matt Paul Catalano | https://unsplash.com/photos/0QEG_xOoY7Y |
| 14 | 山あいの湖 | Ivana Cajina | https://unsplash.com/photos/wDb8v95nkak |
| 15 | 鏡の湖 | Gabor Koszegi | https://unsplash.com/photos/fps3SRiQqoQ |
| 16 | 湖の朝 | Daniel Gomez | https://unsplash.com/photos/EB8QZStPYMU |
| 17 | 霧の森 | Andrew Coelho | https://unsplash.com/photos/aL7SA1ASVdQ |
| 18 | 木漏れ日の道 | Juan Lagunas | https://unsplash.com/photos/e1HdgnBI0zA |
| 19 | 葉脈 | Yoksel Zok | https://unsplash.com/photos/LdDewlTIn34 |
| 20 | 光の差す森 | Johannes Plenio | https://unsplash.com/photos/RwHv7LgeC7s |
| 21 | 紅葉を見上げる | Daniil Silantev | https://unsplash.com/photos/4XYoPai3Mv0 |
| 22 | 落ち葉の模様 | Jeremy Thomas | https://unsplash.com/photos/O6N9RV2rzX8 |
| 23 | 赤い花 | Amir Esrafili | https://unsplash.com/photos/X8Cao0DbiDg |
| 24 | 赤の中の一輪 | Allec Gomes | https://unsplash.com/photos/TapDWPQUsQY |
| 25 | 夏のひまわり | Aaron Burden | https://unsplash.com/photos/2IzoIHBgYAo |
| 26 | ひまわり一輪 | Paul Green | https://unsplash.com/photos/5lRxNLHfZOY |
| 27 | ラベンダー畑 | Antony BEC | https://unsplash.com/photos/nD9tEn63suc |
| 28 | 桜の空 | AJ | https://unsplash.com/photos/McsNra2VRQQ |
| 29 | 枝の桜 | Kiriakos Verros | https://unsplash.com/photos/YljyOLIE_N0 |
| 30 | 水辺の桜 | Mark Tegethoff | https://unsplash.com/photos/NMLv5HQZnK4 |
| 31 | 雪の朝 | Adam Chang | https://unsplash.com/photos/IWenq-4JHqo |
| 32 | 雪原 | Ryan Le | https://unsplash.com/photos/HQ9OgAv6als |
| 33 | 凍る朝 | Max Bottinger | https://unsplash.com/photos/ZpB56GzDELo |
| 34 | 壁の葉影 | Milad Fakurian | https://unsplash.com/photos/GAnCCU7mqIU |
| 35 | 見上げた建物 | Anders Jilden | https://unsplash.com/photos/Sc5RKXLBjGg |
| 36 | 曲線の壁 | Ricardo Gomez Angel | https://unsplash.com/photos/PzYiCWOHtfU |
| 37 | 六角形の壁 | Leonardo Vargas | https://unsplash.com/photos/rOvxxb4cxZo |
| 38 | 白いらせん階段 | Wim van 't Einde | https://unsplash.com/photos/Q5vfWNQQbhc |
| 39 | らせんを見上げる | Wolfgang Weiser | https://unsplash.com/photos/4-HWH7iXU9o |
| 40 | 古い木の扉 | Ruben Hanssen | https://unsplash.com/photos/EVnw-Y1Bxyg |
| 41 | 懐中時計 | Andrik Langfield | https://unsplash.com/photos/0rTCXZM7Xfo |
| 42 | 柱時計 | Meghan Gordon | https://unsplash.com/photos/w6692cmMbxQ |
| 43 | 香ばしい一杯 | Ante Samarzija | https://unsplash.com/photos/lsmu0rUhUOk |
| 44 | 白いカップ | Denis Zak | https://unsplash.com/photos/xIcg61GWav8 |
| 45 | ラテアート | T | https://unsplash.com/photos/UWidxu7nZNg |
| 46 | パンを切る | Pesce Huang | https://unsplash.com/photos/XS6oYlde5rc |
| 47 | 焼きたて | Laura Ockel | https://unsplash.com/photos/uugOo5Lr_iM |
| 48 | オレンジの山 | Jen Gunter | https://unsplash.com/photos/A4BBdJQu2co |
| 49 | 輪切りのオレンジ | Lucas George Wendt | https://unsplash.com/photos/8ZGgg6rhzxs |
| 50 | 白い花瓶 | Mary Skrynnikova | https://unsplash.com/photos/uluH5a0sRdw |
| 51 | 赤い実の花瓶 | Sergey Semin | https://unsplash.com/photos/GRZFamgkbG8 |
| 52 | 光の差す花 | Maria Ionova | https://unsplash.com/photos/k8yCrnGObZY |
| 53 | 葡萄と花瓶 | Nastia Petruk | https://unsplash.com/photos/YKDBj-ewtJk |
| 54 | 土をかたちに | Anne Nygard | https://unsplash.com/photos/G4IB-r6nsJI |
| 55 | 庭園の朱 | David Emrich | https://unsplash.com/photos/VCM99u6HltA |
| 56 | 金閣の映り込み | Erik Eastman | https://unsplash.com/photos/wJj5Bs1jHxg |
| 57 | 紅葉の寺 | Omkar Jori | https://unsplash.com/photos/YbcX7QktfjA |
| 58 | ネオンの通り | Hakan Nural | https://unsplash.com/photos/DZ66ut4KQzs |
| 59 | 夜の信号 | Tsvetoslav Hristov | https://unsplash.com/photos/iJ-uantQb9I |
| 60 | 青空と信号 | Eliobed Suarez | https://unsplash.com/photos/PN-YnI5stdQ |
| 61 | 透明な瓶 | A R | https://unsplash.com/photos/anwgJufMts4 |
| 62 | 色とりどりの瓶 | Andrey Haimin | https://unsplash.com/photos/QWLQ9vgQEDw |
| 63 | 小さな花瓶たち | James Cousins | https://unsplash.com/photos/nBHT1k1nHfc |
| 64 | 金色の玉ボケ | Karine Germain | https://unsplash.com/photos/VOoo-QFL7Uo |
| 65 | 桃色のボケ | Alexander Grey | https://unsplash.com/photos/NkQD-RHhbvY |
| 66 | フィルムカメラ | NordWood Themes | https://unsplash.com/photos/F3Dde_9thd8 |
| 67 | 手のひらのカメラ | Tuaans | https://unsplash.com/photos/QpkvxElLJ78 |
| 68 | 古いカメラ | Didier Castelain | https://unsplash.com/photos/Cu_Gn4j6Fis |
| 69 | 布団の中の猫 | Kate Stone Matheson | https://unsplash.com/photos/uy5t-CJuIK4 |
| 70 | 草の上の猫 | Yue WU | https://unsplash.com/photos/1awGskRJlKs |
| 71 | 朝の窓辺 | Aimee Giles | https://unsplash.com/photos/u1QfqxhsrXQ |
| 72 | 霧の針葉樹 | Dejan Zakic | https://unsplash.com/photos/rr2EF3J5F2Y |
| 73 | 暗い森の道 | Alexander Hohn | https://unsplash.com/photos/rFkXBLAwN18 |
| 74 | 駅の光 | Ilia Bronskiy | https://unsplash.com/photos/fWB4zQDl5WI |
| 75 | 霧のホーム | Dongsh | https://unsplash.com/photos/rL1arlJ12SQ |
| 76 | 自転車の路地 | Travis Fish | https://unsplash.com/photos/k41x3iBJzno |
| 77 | 芽吹き | Fahim mohammed jaseem | https://unsplash.com/photos/SWAHvtC8S2E |
| 78 | 並ぶ芽 | Markus Spiske | https://unsplash.com/photos/vrbZVyX2k4I |
| 79 | 古い書斎 | Nikolai Sidorov | https://unsplash.com/photos/RBGIWOZJVU0 |
| 80 | 積み上げた本 | Ed Robertson | https://unsplash.com/photos/eeSdJfLfx1A |
| 81 | 古い鍵 | Everyday basics | https://unsplash.com/photos/GJY1eAw6tn8 |
| 82 | 鍵穴の向こう | T | https://unsplash.com/photos/6KYtZCjbC2M |
| 83 | 壁の絵 | Mateo Krossler | https://unsplash.com/photos/KsOWP1sH6W4 |
| 84 | 遠くの山並み | Tobias Keller | https://unsplash.com/photos/73F4pKoUkM0 |
| 85 | 朝焼けの峰 | Gantavya Bhatt | https://unsplash.com/photos/mmcSaJrRuCM |
| 86 | 黒い砂丘 | Baher Khairy | https://unsplash.com/photos/eHkhOBfXoBc |
| 87 | 白い砂丘 | Royce Fonseca | https://unsplash.com/photos/bsWh6w4nQio |
| 88 | 砂丘の影 | Raul Mermans Garcia | https://unsplash.com/photos/8IZGBrOAdEY |
| 89 | えびのラーメン | Michele Blackwell | https://unsplash.com/photos/rAyCBQTH7ws |
| 90 | 湯気のラーメン | Karthick Gislen | https://unsplash.com/photos/bfzAPllbqb0 |
| 91 | うろこ模様の壁 | Andrew Ridley | https://unsplash.com/photos/jR4Zf-riEjI |
| 92 | 青いタイル | Aliya Sam | https://unsplash.com/photos/4OJtJo7Yqvg |
| 93 | 空のしゃぼん玉 | Oskari Rasanen | https://unsplash.com/photos/jntZsbQ1WoU |
| 94 | 大きなしゃぼん玉 | Alfred Kenneally | https://unsplash.com/photos/swdRH05wYhA |
| 95 | 赤いろうそく | David Tomaseti | https://unsplash.com/photos/AaZlf5FgUws |
| 96 | ひとつの灯り | Sixteen Miles Out | https://unsplash.com/photos/QhlWFtwBBlI |
| 97 | 綿毛の旅 | Saad Chaudhry | https://unsplash.com/photos/YNM4KStg78I |
| 98 | たんぽぽの綿毛 | Herbert Goetsch | https://unsplash.com/photos/SGKQh9wNgAk |
| 99 | 空へ灯る | sayan Nath | https://unsplash.com/photos/IgDtMnJxYMg |
| 100 | 無数の灯り | Melanie Magdalena | https://unsplash.com/photos/KpBAYMNf9Tw |
