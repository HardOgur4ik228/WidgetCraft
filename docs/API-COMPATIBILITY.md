# Scriptable compatibility

WidgetCraft runs widget scripts in a fresh QuickJS worker. Open **Compatibility** in the app for the searchable API list. Run warnings and errors appear in **Problems**.

| API | Studio behavior |
| --- | --- |
| ListWidget, WidgetStack, WidgetText, WidgetImage | Build nested widget previews with styling, spacing, images, gradients, and standard widget families. Rendering uses browser layout. Native sizing and text metrics can differ. The `present…()` methods populate the currently selected preview. |
| WidgetDate | Call `addDate()` on a widget or stack. Date, time, relative, offset, and timer styles are available. The preview updates relative, offset, and timer text as time passes. Absolute formatting uses English (US) conventions in the preview time zone. |
| DrawContext, Path, SFSymbol | Draw shapes, text, and supported images using browser vector rendering. SFSymbol uses a local icon mapping and placeholders for unknown names. |
| DateFormatter, RelativeDateTimeFormatter | Common DateFormatter patterns and standard styles work with approximate date parsing and English month and weekday names. RelativeDateTimeFormatter supports named and numeric text through `Intl.RelativeTimeFormat`, with approximate unit boundaries. |
| Request | Load strings, JSON, Data, or raster images through the public HTTP(S) broker. Request bodies can be text. The broker limits response size and keeps TLS validation enabled. Redirects, binary bodies, and multipart helpers are unavailable. |
| Data, Image | Convert between strings, byte arrays, standard Base64 and binary data. Byte decoding accepts supported IANA labels and defaults to UTF-8 with Unicode BOM detection. Image supports PNG, JPEG, GIF, WebP, and AVIF with recognized raster headers. Data.fromPNG and Data.fromJPEG preserve images already in that format. Studio has no image transcoder. |
| FileManager, Keychain | FileManager.local and FileManager.iCloud use the same project-scoped virtual files, including binary data and raster images. Keychain stores project-scoped key/value pairs. Desktop storage does not sync to iCloud or the iOS Keychain. |
| importModule, module | Synchronously load sibling JavaScript files in the current project. Use `module.exports`; exported functions can return promises. Each import is evaluated once per run. |
| Timer, Script | Timers use milliseconds and can repeat or be invalidated. Pending timers and brokered calls can keep a run open until it reaches its deadline. Script.complete clears scheduled timers after explicit completion and allows the top-level script to settle. |
| Device, config, args | Widget family, parameter, dark appearance, screen size, scale, and phone or tablet type come from preview settings. Locale and OS version are simulated. Battery state, Siri, Shortcuts, and share-sheet inputs are unavailable. |
| WebView, Alert, Notification, Location, Calendar, CalendarEvent | Common operations provide explicit Studio diagnostics. They require a Scriptable device for their native behavior. |

`ListWidget.refreshAfterDate` records a hint. It does not schedule another Studio run. iOS determines actual widget refresh timing.

The API behavior is based on the official Scriptable references. [API reference](https://scriptable.app/docs/), [WidgetDate](https://scriptable.app/docs/reference/widgetdate/), [Data](https://scriptable.app/docs/reference/data/), [Image](https://scriptable.app/docs/reference/image/), [Timer](https://scriptable.app/docs/reference/timer/), [RelativeDateTimeFormatter](https://scriptable.app/docs/reference/relativedatetimeformatter/).

## Import a project file

Add a project file named `format.js`.

```js
module.exports = {
  count(value) {
    return String(value).padStart(2, '0')
  }
}
```

In the widget entry file, import the helper and use its export.

```js
const {count} = importModule('format')
const widget = new ListWidget()
widget.addText(count(4))
Script.setWidget(widget)
```

Module names are case-insensitive. An optional `./` prefix and `.js` extension work. If two files match, rename one to disambiguate. Modules resolve inside the current project. Path traversal, absolute paths, host packages, direct network imports, ESM syntax, and top-level `await` inside synchronous modules are unavailable. Imported functions can use `await` by declaring themselves `async`. [importModule](https://scriptable.app/docs/reference/importmodule/), [module](https://scriptable.app/docs/reference/module/).

## Display a live countdown

```js
const widget = new ListWidget()
widget.addText('Time remaining')
const countdown = widget.addDate(new Date(Date.now() + 5 * 60 * 1000))
countdown.applyTimerStyle()
countdown.font = Font.boldSystemFont(24)
Script.setWidget(widget)
```

The preview updates the text in place. Timer callbacks are available for work during an active run. [WidgetDate](https://scriptable.app/docs/reference/widgetdate/), [Timer](https://scriptable.app/docs/reference/timer/).
