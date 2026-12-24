--[[
@author: Mohammad Al-Jarrah

Filter of the notes (switched on in notes/_metadata.yml). Two kinds of blocks in a note become HTML here:

    ::: {.more title="See the proof"}         text that stays closed until the reader selects the title;
    Any text, equations, or figures.          it works without JavaScript and by keyboard
    :::

    ::: {.nf figure="maps" alt="..."}         a figure drawn in the browser: figures.js, in the note's folder, holds
    :::                                       the drawing "maps" (with its numbers, if any, in data.js), and maps.svg
                                              replaces it without JavaScript

The filter also sets "Figure 1." in bold, keeps short formulas and the punctuation after them on one line, adds the contents
list that small screens show under the title, and loads the scripts, only on the pages that need them. It runs last
(post-render), when the numbers of equations, figures, and propositions are known.
]]

local has_more, has_figures = false, false   -- what the page contains
local sections = pandoc.List({})             -- lines of the contents list

-- --- Helpers ---

-- Inline content as HTML, with formulas left for KaTeX.
local function inline_html(inlines)
  local options = pandoc.WriterOptions({ html_math_method = "katex" })
  local html = pandoc.write(pandoc.Pandoc({ pandoc.Plain(inlines) }), "html", options)
  return (html:gsub("%s+$", ""))
end

-- Text that is safe inside a double-quoted HTML attribute.
local function attribute(text)
  return (text:gsub("&", "&amp;"):gsub('"', "&quot;"):gsub("<", "&lt;"):gsub(">", "&gt;"))
end

-- True when a file exists in the folder of the page.
local function beside_page(name)
  local file = io.open(pandoc.path.join({ pandoc.path.directory(quarto.doc.input_file), name }), "r")
  if file then file:close() end
  return file ~= nil
end

-- --- Blocks ---

-- Closed block: <details>, with the title as the line to select.
local function more(el)
  has_more = true
  local title = pandoc.utils.blocks_to_inlines(pandoc.read(el.attributes["title"] or "See more", "markdown").blocks)
  local id = el.identifier ~= "" and (' id="' .. el.identifier .. '"') or ""   -- optional, to link to the block
  local out = pandoc.List({ pandoc.RawBlock("html", '<details class="note-more"' .. id .. "><summary>"
    .. inline_html(title) .. '</summary>\n<div class="note-more-body">') })
  out:extend(el.content)
  out:insert(pandoc.RawBlock("html", "</div>\n</details>"))
  return out
end

-- Figure: an empty stage for the script, and the still picture for readers without JavaScript.
local function figure(el)
  has_figures = true
  local name, alt = el.attributes["figure"], attribute(el.attributes["alt"] or "")
  if not beside_page(name .. ".svg") then quarto.log.warning("notes.lua: missing still picture " .. name .. ".svg") end
  return pandoc.RawBlock("html", '<div class="nf" data-figure="' .. name .. '" data-alt="' .. alt .. '"><noscript><img src="'
    .. name .. '.svg" alt="' .. alt .. '" loading="lazy"></noscript></div>')
end

local function Div(el)
  if el.classes:includes("more") then return more(el) end
  if el.classes:includes("nf") then return figure(el) end
end

-- Caption: "Figure 1: Text" becomes "<strong>Figure 1.</strong> Text", as on the home page.
local function Plain(el)
  local c = el.content   -- Quarto writes the label as: Figure, no-break space, number, colon
  if #c > 4 and c[1].t == "Str" and (c[1].text == "Figure" or c[1].text == "Table") and c[4].t == "Str" and c[4].text == ":" then
    local label = pandoc.Strong({ c[1], c[2], c[3], pandoc.Str(".") })
    for _ = 1, 4 do c:remove(1) end
    c:insert(1, label)
    return el
  end
end

-- Length of a formula, as the approximate number of symbols that it shows.
local function symbols(tex)
  tex = tex:gsub("\\overline", ""):gsub("\\mathrm", ""):gsub("\\[bB]ig[lr]?", ""):gsub("\\[,;! ]", ""):gsub("\\%a+", "x")
  return #tex:gsub("[%s{}_^\\]", "")
end

-- Formulas in the text: a short one stays on one line, and so does the punctuation after a longer one (a browser may otherwise
-- start a line with the comma). A long formula must be free to break.
local function Inlines(inlines)
  local out, i = pandoc.List({}), 1
  while i <= #inlines do
    local el, after = inlines[i], inlines[i + 1]
    local formula = el.t == "Math" and el.mathtype == "InlineMath"
    if formula and after and after.t == "Str" and after.text:match("^[%-,.;:?!)]") and symbols(el.text) <= 24 then
      out:insert(pandoc.Span({ el, after }, { class = "note-together" }))
      i = i + 2
    else
      out:insert(formula and symbols(el.text) <= 14 and pandoc.Span({ el }, { class = "note-together" }) or el)
      i = i + 1
    end
  end
  return out
end

-- Section titles, for the contents list.
local function Header(el)
  if el.level == 2 and el.identifier ~= "" then
    local plain = el.classes:includes("unnumbered") and ' class="is-plain"' or ""
    sections:insert("<li" .. plain .. '><a href="#' .. el.identifier .. '">' .. inline_html(el.content) .. "</a></li>")
  end
end

-- The header comment of notes/_macros.qmd stays out of the page.
local function RawBlock(el)
  if el.format == "html" and el.text:match("^%s*<!%-%-") and el.text:find("@author", 1, true) then return {} end
end

-- --- Page ---

-- In the title, which is set in large type, a word with a hyphen stays on one line.
local function whole_words(title)
  return title:walk({ Str = function(el)
    if el.text:match("%a%-%a") then return pandoc.Span({ el }, { class = "note-together" }) end
  end })
end

local function Pandoc(doc)
  if pandoc.utils.type(doc.meta.title) == "Inlines" then doc.meta.title = whole_words(doc.meta.title) end
  if has_more then
    local _, first = doc.blocks:find_if(function(b) return b.t == "Header" and b.level == 2 end)
    if first then
      doc.blocks:insert(first, pandoc.RawBlock("html",
        '<p class="note-tools"><button type="button" class="note-open-all" hidden></button></p>'))
    end
  end
  if PANDOC_WRITER_OPTIONS.table_of_contents and #sections > 0 then
    doc.blocks:insert(1, pandoc.RawBlock("html", '<details class="note-contents"><summary>Contents</summary><ol>'
      .. table.concat(sections) .. "</ol></details>"))
  end
  if has_more or has_figures then
    quarto.doc.add_html_dependency({
      name = "notes",
      version = "1",
      scripts = { { path = "../js/notes.js", afterBody = true } },
      stylesheets = has_figures and { "../theme/note-figures.css" } or nil,
    })
    for _, script in ipairs(has_figures and { "data.js", "figures.js" } or {}) do
      if beside_page(script) then quarto.doc.include_text("after-body", '<script src="' .. script .. '"></script>') end
    end
  end
  return doc
end

if not quarto.doc.is_format("html") then return {} end
return { { Div = Div, Plain = Plain, Header = Header, RawBlock = RawBlock }, { Inlines = Inlines }, { Pandoc = Pandoc } }
