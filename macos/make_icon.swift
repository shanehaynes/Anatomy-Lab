// Renders the 1024 px app icon: a minimal figure on a dark tile, cut by a blue section plane.
// swift macos/make_icon.swift <out.png>
import AppKit

let out = CommandLine.arguments[1]
let S: CGFloat = 1024
let img = NSImage(size: NSSize(width: S, height: S))
img.lockFocus()
let ctx = NSGraphicsContext.current!.cgContext

// macOS icon grid: 824 px tile with ~185 px corner radius, centred
let tile = CGRect(x: 100, y: 100, width: 824, height: 824)
let tilePath = CGPath(roundedRect: tile, cornerWidth: 185, cornerHeight: 185, transform: nil)
ctx.saveGState()
ctx.addPath(tilePath)
ctx.clip()
let bg = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
                    colors: [NSColor(red: 0.16, green: 0.19, blue: 0.25, alpha: 1).cgColor,
                             NSColor(red: 0.06, green: 0.07, blue: 0.09, alpha: 1).cgColor] as CFArray,
                    locations: [0, 1])!
ctx.drawRadialGradient(bg, startCenter: CGPoint(x: 512, y: 700), startRadius: 0, endCenter: CGPoint(x: 512, y: 512), endRadius: 640, options: [.drawsAfterEndLocation])

let ivory = NSColor(red: 0.94, green: 0.90, blue: 0.83, alpha: 1)
ivory.setFill()
ivory.setStroke()
// head
NSBezierPath(ovalIn: NSRect(x: 462, y: 712, width: 100, height: 112)).fill()
// limbs and trunk as round-capped strokes
func limb(_ pts: [CGPoint], _ w: CGFloat) {
    let p = NSBezierPath()
    p.lineWidth = w
    p.lineCapStyle = .round
    p.lineJoinStyle = .round
    p.move(to: pts[0])
    for q in pts.dropFirst() { p.line(to: q) }
    p.stroke()
}
limb([CGPoint(x: 512, y: 680), CGPoint(x: 512, y: 470)], 112)              // trunk
limb([CGPoint(x: 452, y: 650), CGPoint(x: 378, y: 520), CGPoint(x: 352, y: 400)], 44) // right arm
limb([CGPoint(x: 572, y: 650), CGPoint(x: 646, y: 520), CGPoint(x: 672, y: 400)], 44) // left arm
limb([CGPoint(x: 482, y: 450), CGPoint(x: 466, y: 300), CGPoint(x: 458, y: 190)], 56) // right leg
limb([CGPoint(x: 542, y: 450), CGPoint(x: 558, y: 300), CGPoint(x: 566, y: 190)], 56) // left leg

// section plane: a thin bright band with a soft glow
let blue = NSColor(red: 0.38, green: 0.71, blue: 1.0, alpha: 1)
ctx.setShadow(offset: .zero, blur: 28, color: blue.withAlphaComponent(0.9).cgColor)
blue.setFill()
NSBezierPath(roundedRect: NSRect(x: 214, y: 566, width: 596, height: 14), xRadius: 7, yRadius: 7).fill()
ctx.restoreGState()

img.unlockFocus()
let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
