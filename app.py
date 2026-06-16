import re
import html
import time
import hashlib
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request
import requests

app = Flask(__name__)

# In-memory cache variables
CACHE_DURATION = 300  # Cache duration in seconds (5 minutes)
cached_releases = None
last_fetch_time = 0

def clean_html(html_str):
    """Strip HTML tags and unescape XML/HTML entities for plain-text use."""
    # Remove HTML tags using a regex
    text = re.sub(r'<[^>]+>', '', html_str)
    # Unescape HTML entities (e.g. &amp;, &lt;, &gt;, &#39;, &quot;)
    text = html.unescape(text)
    # Normalize whitespace
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def parse_entry_content(content_html):
    """Parse the CDATA HTML of an Atom feed entry and split it by <h3> tag headers."""
    # Split content_html by <h3> tags case-insensitively
    parts = re.split(r'<h3[^>]*>', content_html, flags=re.IGNORECASE)
    updates = []
    for part in parts:
        if not part.strip():
            continue
        # Split into the type header and description content
        sub_parts = re.split(r'</h3[^>]*>', part, maxsplit=1, flags=re.IGNORECASE)
        if len(sub_parts) == 2:
            type_str = sub_parts[0].strip()
            desc_html = sub_parts[1].strip()
            raw_text = clean_html(desc_html)
            updates.append({
                'type': type_str,
                'html_content': desc_html,
                'raw_text': raw_text
            })
    return updates

def fetch_and_parse_releases(force_refresh=False):
    """Fetch the feed from the Google Cloud URL, parse the XML, and update the cache."""
    global cached_releases, last_fetch_time
    now = time.time()
    
    # Return cache if valid and refresh not forced
    if not force_refresh and cached_releases and (now - last_fetch_time) < CACHE_DURATION:
        return cached_releases, "cached"
    
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    try:
        response = requests.get(url, timeout=10)
        response.raise_for_status()
        xml_content = response.text
    except Exception as e:
        # Fallback to cache on network/server error if available
        if cached_releases:
            return cached_releases, "fallback_cache"
        raise e

    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError as e:
        if cached_releases:
            return cached_releases, "fallback_cache"
        raise e

    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    releases = []

    for entry in root.findall('atom:entry', ns):
        # Extract title (which represents the release date)
        title_el = entry.find('atom:title', ns)
        date_str = title_el.text.strip() if title_el is not None else "Unknown Date"

        # Extract timestamp
        updated_el = entry.find('atom:updated', ns)
        timestamp = updated_el.text.strip() if updated_el is not None else ""

        # Extract original alternate page link
        link_href = ""
        for link_el in entry.findall('atom:link', ns):
            rel = link_el.attrib.get('rel', 'alternate')
            if rel == 'alternate':
                link_href = link_el.attrib.get('href', '')
                break
        
        # Extract content HTML CDATA
        content_el = entry.find('atom:content', ns)
        content_html = content_el.text if content_el is not None else ""

        if not content_html:
            continue

        # Split content into individual updates (e.g. by Feature, Issue, etc.)
        sub_items = parse_entry_content(content_html)
        
        for idx, item in enumerate(sub_items):
            # Create a unique, deterministic ID for each update item based on fields
            raw_id_source = f"{date_str}-{item['type']}-{item['raw_text'][:50]}"
            item_id = hashlib.md5(raw_id_source.encode('utf-8')).hexdigest()
            
            releases.append({
                'id': item_id,
                'date': date_str,
                'timestamp': timestamp,
                'type': item['type'],
                'html_content': item['html_content'],
                'raw_text': item['raw_text'],
                'link': link_href
            })

    cached_releases = releases
    last_fetch_time = now
    return releases, "live"

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        releases, source = fetch_and_parse_releases(force_refresh=force_refresh)
        return jsonify({
            'success': True,
            'source': source,
            'count': len(releases),
            'releases': releases
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=8000)
