from . import careers, linkedin, naukri, wellfound

# Source name -> module exposing ``search(fetcher, params)``.
SOURCES = {
    "linkedin": linkedin,
    "naukri": naukri,
    "wellfound": wellfound,
    "careers": careers,
}
SOURCE_NAMES = ["linkedin", "naukri", "wellfound", "careers"]
