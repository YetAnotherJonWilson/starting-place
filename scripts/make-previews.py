"""Makes the public design previews under public/preview/ from two appspec-design mockups:
the landing tour (ui-17) and the builder tour (ui-23). Removes the design notes and the
mockup's heading and intro, and puts a short plain header in their place."""
import re, sys, pathlib

MOCKUPS = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

def remove_element(html, start):
    """Removes the element whose start tag begins at `start`, counting nested tags of its name."""
    name = re.match(r"<(\w+)", html[start:]).group(1)
    depth, i = 0, start
    pat = re.compile(r"<(/?)%s\b[^>]*>" % name)
    for m in pat.finditer(html, start):
        depth += -1 if m.group(1) else 1
        if depth == 0:
            return html[:start] + html[m.end():]
    raise ValueError("unbalanced " + name)

def remove_all(html, opener):
    while (i := html.find(opener)) != -1:
        html = remove_element(html, i)
    return html

HEADER_CSS = """
<style>
  .pv-head { max-width: 1280px; margin: 0 0 20px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  .pv-head .pv-tag { display: inline-block; font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: #08080f; background: #00e5ff; border-radius: 99px; padding: 3px 10px; margin-bottom: 10px; }
  .pv-head h1 { font-size: 26px; margin: 0 0 8px; }
  .pv-head p { color: #b0b0c0; font-size: 15px; line-height: 1.5; margin: 0 0 6px; max-width: 900px; }
  .pv-head a { color: #00e5ff; }
</style>
"""

def header(title, lines):
    ps = "".join(f"<p>{l}</p>" for l in lines)
    return (f'<div class="pv-head"><span class="pv-tag">Design preview</span><h1>{title}</h1>{ps}'
            f'<p>Drawn for a computer screen. <a href="/preview/">All previews</a> · <a href="/">Try the working wizard</a></p></div>')

def make(src, dst, title, page_title, lines, drop=()):
    html = (MOCKUPS / src).read_text()
    html = re.sub(r"<title>.*?</title>", f"<title>{page_title}</title>", html, flags=re.S)
    html = html.replace("</head>", HEADER_CSS + "</head>", 1)
    h1 = html.find("<h1")
    html = remove_element(html, h1)
    intro = html.find('<div class="intro">')
    html = remove_element(html, intro)
    html = html[:h1] + header(title, lines) + html[h1:]
    html = remove_all(html, '<div class="notes">')
    for old, new in drop:
        assert old in html, old
        html = html.replace(old, new)
    (OUT / dst).write_text(html)

make("ui-17-tour-owner-header.html", "landing-tour.html",
     "The landing tour",
     "Landing tour · design preview",
     ["The first thing a visitor to starting.place will see: a short tour of an example person's page, "
      "the small atproto apps on it, and how one of them was made, ending on a choice to build a page or an app. "
      "Maya, Tomas and their apps are made up.",
      "This is a clickable drawing of what we plan to build, not the working site. Step through it with the arrows "
      "at the sides, your arrow keys, or the scene buttons under the picture."],
     drop=[('<h2>The tour, then the opening question</h2>\n<div class="sub">Opens on scene 1 and waits. Scenes and words as in mockup 12.</div>', '')])

make("ui-23-builder-tour.html", "builder-tour.html",
     "The builder tour",
     "Builder tour · design preview",
     ["The first time someone opens the app builder, a short tour walks through it one part at a time: "
      "the answers they give, the requirements drawn from them, the data stored in their own repo, "
      "the components that use it, and the app taking shape in the preview.",
      "This is a clickable drawing of what we plan to build, not the working site. Step through it with the arrows "
      "at the sides, your arrow keys, or the scene buttons above the picture."])
