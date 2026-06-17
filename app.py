import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime
import requests
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_FILE = "releases_cache.json"

# In-memory cache for simplicity
_cache = {
    "data": None,
    "last_fetched": None
}

def clean_html_tags(html_content):
    """Utility function to clean HTML tags and normalize text for tweet content."""
    # Replace common formatting with text equivalents
    text = html_content
    # Code formatting
    text = re.sub(r'<code>(.*?)</code>', r'"\1"', text)
    text = re.sub(r'<strong>(.*?)</strong>', r'\1', text)
    text = re.sub(r'<b>(.*?)</b>', r'\1', text)
    text = re.sub(r'<em>(.*?)</em>', r'\1', text)
    # Remove all HTML tags
    text = re.sub(r'<[^>]+>', '', text)
    # Replace multiple spaces/newlines with a single space
    text = re.sub(r'\s+', ' ', text)
    return text.strip()

def fetch_and_parse_feed(force_refresh=False):
    """Fetches the Google BigQuery release notes RSS/Atom feed and parses it."""
    global _cache
    
    # Return cache if available and not force refresh
    if not force_refresh and _cache["data"] is not None:
        return _cache["data"], True
    
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        response = requests.get(FEED_URL, headers=headers, timeout=15)
        response.raise_for_status()
        
        xml_content = response.content
        root = ET.fromstring(xml_content)
        
        # XML namespace for Atom
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        entries = root.findall('atom:entry', ns)
        
        parsed_items = []
        for index, entry in enumerate(entries):
            # Parse entry details
            entry_id = entry.find('atom:id', ns).text if entry.find('atom:id', ns) is not None else f"release-{index}"
            date_str = entry.find('atom:title', ns).text if entry.find('atom:title', ns) is not None else "Unknown Date"
            updated_str = entry.find('atom:updated', ns).text if entry.find('atom:updated', ns) is not None else ""
            
            content_el = entry.find('atom:content', ns)
            content_html = content_el.text if content_el is not None else ""
            
            # Group by <h3> tags. Usually Google release feed format has <h3>Announcement</h3>, <h3>Feature</h3> etc.
            matches = list(re.finditer(r'<h3>(.*?)</h3>', content_html))
            
            if not matches:
                # Fallback if there are no <h3> tags
                clean_text = clean_html_tags(content_html)
                parsed_items.append({
                    'id': f"{entry_id}-0",
                    'date': date_str,
                    'raw_updated': updated_str,
                    'type': 'Update',
                    'content_html': content_html,
                    'content_text': clean_text
                })
                continue
                
            for i, match in enumerate(matches):
                update_type = match.group(1).strip()
                start_pos = match.end()
                end_pos = matches[i+1].start() if i + 1 < len(matches) else len(content_html)
                
                item_html = content_html[start_pos:end_pos].strip()
                clean_text = clean_html_tags(item_html)
                
                parsed_items.append({
                    'id': f"{entry_id}-{i}",
                    'date': date_str,
                    'raw_updated': updated_str,
                    'type': update_type,
                    'content_html': item_html,
                    'content_text': clean_text
                })
                
        _cache["data"] = parsed_items
        _cache["last_fetched"] = datetime.now().isoformat()
        return parsed_items, False
        
    except Exception as e:
        print(f"Error fetching or parsing feed: {e}")
        # If fetch fails but we have cached data, fallback to it
        if _cache["data"] is not None:
            return _cache["data"], True
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        releases, is_cached = fetch_and_parse_feed(force_refresh=force_refresh)
        return jsonify({
            'success': True,
            'count': len(releases),
            'last_updated': _cache["last_fetched"],
            'is_cached': is_cached,
            'releases': releases
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000, debug=True)
