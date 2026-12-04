import SwiftUI
import WebKit
import UIKit

@main
struct AIMissHuyenApp: App {
    var body: some Scene {
        WindowGroup {
            WebView()
                .ignoresSafeArea(.container, edges: .all)
                .background(Color(red: 247/255, green: 243/255, blue: 248/255))
                .preferredColorScheme(.dark)
        }
    }
}

final class Bridge: NSObject, WKScriptMessageHandler {
    weak var web: WKWebView?

    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let d = message.body as? [String: Any],
              let id = (d["id"] as? NSNumber)?.intValue,
              let action = d["action"] as? String else { return }
        let args = d["args"] as? [String: Any] ?? [:]
        switch action {
        case "http": http(id, args)
        case "save": save(id, args)
        case "share", "open": share(id, args)
        case "copy":
            UIPasteboard.general.string = args["text"] as? String ?? ""
            reply(id, ["ok": true])
        default: reply(id, ["error": "unknown action"])
        }
    }

    func reply(_ id: Int, _ obj: [String: Any]) {
        let json: String
        if let data = try? JSONSerialization.data(withJSONObject: obj),
           let s = String(data: data, encoding: .utf8) {
            json = s
        } else {
            json = "{\"error\":\"json\"}"
        }
        DispatchQueue.main.async {
            self.web?.evaluateJavaScript("window.__nativeCb(\(id), \(json))", completionHandler: nil)
        }
    }

    func http(_ id: Int, _ a: [String: Any]) {
        guard let s = a["url"] as? String, let url = URL(string: s) else {
            reply(id, ["error": "Địa chỉ không hợp lệ"]); return
        }
        var req = URLRequest(url: url)
        req.httpMethod = a["method"] as? String ?? "GET"
        req.timeoutInterval = 240
        if let h = a["headers"] as? [String: Any] {
            for (k, v) in h { req.setValue("\(v)", forHTTPHeaderField: k) }
        }
        if let body = a["body"] as? String { req.httpBody = body.data(using: .utf8) }
        URLSession.shared.dataTask(with: req) { data, resp, err in
            if let err = err { self.reply(id, ["error": err.localizedDescription]); return }
            let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            self.reply(id, ["status": status, "body": text])
        }.resume()
    }

    func save(_ id: Int, _ a: [String: Any]) {
        guard let b64 = a["data"] as? String,
              let data = Data(base64Encoded: b64, options: .ignoreUnknownCharacters),
              let name = a["name"] as? String else {
            reply(id, ["error": "Dữ liệu file lỗi"]); return
        }
        do {
            let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            let url = dir.appendingPathComponent(name)
            try data.write(to: url, options: .atomic)
            reply(id, ["ok": true, "uri": url.path, "where": "Tệp > Trên iPhone > AI Miss Huyền"])
        } catch {
            reply(id, ["error": error.localizedDescription])
        }
    }

    func share(_ id: Int, _ a: [String: Any]) {
        guard let path = a["uri"] as? String, !path.isEmpty else {
            reply(id, ["error": "Chưa có file"]); return
        }
        let url = URL(fileURLWithPath: path)
        DispatchQueue.main.async {
            guard let root = UIApplication.shared.connectedScenes
                    .compactMap({ $0 as? UIWindowScene })
                    .flatMap({ $0.windows })
                    .first(where: { $0.isKeyWindow })?.rootViewController else {
                self.reply(id, ["error": "Không mở được bảng chia sẻ"]); return
            }
            var top = root
            while let p = top.presentedViewController { top = p }
            let vc = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let pop = vc.popoverPresentationController {
                pop.sourceView = top.view
                pop.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.maxY - 80, width: 1, height: 1)
                pop.permittedArrowDirections = []
            }
            top.present(vc, animated: true)
            self.reply(id, ["ok": true])
        }
    }
}

struct WebView: UIViewRepresentable {
    let bridge = Bridge()

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.add(bridge, name: "bridge")
        let web = WKWebView(frame: .zero, configuration: config)
        bridge.web = web
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 247/255, green: 243/255, blue: 248/255, alpha: 1)
        web.scrollView.backgroundColor = web.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        if let url = Bundle.main.url(forResource: "index", withExtension: "html") {
            web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
