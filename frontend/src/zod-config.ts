import { z } from "zod";

// サーバーのCSPは eval を許さない。Zodが eval を使えるか試すと、CSPの違反として記録されるため、
// 初めから使わない設定にする。入力の検証の結果は変わらない
z.config({ jitless: true });
