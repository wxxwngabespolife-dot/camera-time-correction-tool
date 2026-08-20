// 強制捜査必要性 報告書作成支援 ── iOSアプリの外枠
//
// 中身はウェブ版とまったく同じ warrant.html（単一ファイル版）で、
// このファイルはそれを包むだけの入れ物である。包む目的は3つ。
//
//   1. App Store か組織の配布の仕組み（Apple Business Manager と MDM）に乗せる
//   2. 通信を仕組みとして塞ぐ（後述の scheme handler により、外部を取りに行けない）
//   3. 全画面表示のときに印刷が使えない問題を、こちら側で埋める
//
// 前提: Mac・Xcode・Appleの開発者登録が要る。詳しくは同じフォルダの README.md。
//
// ── 注意 ──────────────────────────────────────────────
// このファイルはコンパイル・実機動作の確認を行っていない。Macが無いためである。
// 読んで、必要なら直して使うことを前提とした下書きとして扱うこと。
// 特に、保存（localStorage）が独自スキームの下で使えるかは実機で確かめること。
// 使えなくても報告書の作成はできる。下書きが残らなくなるだけで、
// 共用端末ではむしろ望ましい挙動になる。
// ──────────────────────────────────────────────────────

import SwiftUI
import WebKit

// 同梱したHTMLを配るための、このアプリだけのスキーム。
// http/https を使わないので、外部へ出る経路がそもそも存在しない。
// file:// を直接読ませないのは、その場合ブラウザ側の保存領域が
// 使えなかったり、隣のファイルまで読めてしまったりするため。
private let appScheme = "warrant-local"
private let appOrigin = "\(appScheme)://app/"
private let entryFile = "warrant"  // warrant.html を Copy Bundle Resources に入れておく

@main
struct WarrantApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
                // 上端の時計や電波表示に文字が潜り込まないようにする。
                .ignoresSafeArea(edges: .bottom)
        }
    }
}

struct RootView: View {
    var body: some View {
        WebScreen()
    }
}

// MARK: - 画面

struct WebScreen: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()

        // 同梱ファイルを自前で返す。ネットワークは一切使わない。
        config.setURLSchemeHandler(BundleSchemeHandler(), forURLScheme: appScheme)

        // ウェブ版の「印刷 / PDF保存」は window.print() を呼ぶ。
        // WKWebView は既定で何もしないため、こちら側の印刷につなぎ替える。
        let bridge = WKUserScript(
            source: """
            window.print = function () {
              window.webkit.messageHandlers.print.postMessage(null);
            };
            """,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        config.userContentController.addUserScript(bridge)
        config.userContentController.add(context.coordinator, name: "print")

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        // 戻る操作で画面外へ出ないようにする。1画面のアプリなので不要。
        webView.allowsBackForwardNavigationGestures = false
        webView.scrollView.keyboardDismissMode = .interactive
        context.coordinator.webView = webView

        if let url = URL(string: appOrigin + entryFile + ".html") {
            webView.load(URLRequest(url: url))
        }
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        weak var webView: WKWebView?

        // 自分のスキーム以外へは行かせない。
        // 万一HTMLに外部への導線が混ざっても、ここで止まる。
        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            let scheme = navigationAction.request.url?.scheme
            decisionHandler(scheme == appScheme ? .allow : .cancel)
        }

        // window.print() から呼ばれる。
        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard message.name == "print", let webView else { return }
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = "強制捜査必要性 報告書"
            info.orientation = .portrait

            let controller = UIPrintInteractionController.shared
            controller.printInfo = info
            // 画面に見えているものをそのまま刷る。ウェブ版のCSS（@media print）が効く。
            controller.printFormatter = webView.viewPrintFormatter()
            controller.present(animated: true, completionHandler: nil)
        }
    }
}

// MARK: - 同梱ファイルの配り手

/// アプリに同梱したファイルだけを返す。取りに行く先はバンドルの中に限られる。
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    private static let types: [String: String] = [
        "html": "text/html; charset=utf-8",
        "js": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8",
        "png": "image/png",
    ]

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }

        // パスをファイル名と拡張子に分ける。上位フォルダへ抜ける指定は弾く。
        let path = url.path.hasPrefix("/") ? String(url.path.dropFirst()) : url.path
        guard !path.contains("..") else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }
        let name = (path as NSString).deletingPathExtension
        let ext = (path as NSString).pathExtension

        guard
            !name.isEmpty,
            let fileURL = Bundle.main.url(forResource: name, withExtension: ext.isEmpty ? "html" : ext),
            let data = try? Data(contentsOf: fileURL)
        else {
            urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
            return
        }

        let type = Self.types[ext.isEmpty ? "html" : ext] ?? "application/octet-stream"
        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: [
                "Content-Type": type,
                "Content-Length": String(data.count),
                // 中身は同梱物だけ。通信の口（connect-src）を塞ぐ。
                // 画面の中身はすべてHTMLに畳み込まれているので、
                // 'unsafe-inline' を許しても外部の脚本が入る余地はない。
                "Content-Security-Policy":
                    "default-src 'self' data:; script-src 'self' 'unsafe-inline'; "
                    + "style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                    + "connect-src 'none'; form-action 'none'; base-uri 'none'",
            ]
        )!

        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
}
