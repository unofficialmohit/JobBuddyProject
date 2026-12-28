from types import SimpleNamespace

from . import builtin, careers, jobbank, linkedin, naukri, network, wellfound

# Source name -> object exposing ``search(fetcher, params)``.
SOURCES = {
    "linkedin": linkedin,
    "naukri": naukri,
    "wellfound": wellfound,
    "careers": careers,
    # regional job sites (for users elsewhere the API asks for their remote jobs only)
    "builtin": builtin,
    "jobbank": jobbank,
    "jobberman": SimpleNamespace(search=network.search_for("jobberman")),
    "brightermonday": SimpleNamespace(search=network.search_for("brightermonday")),
}
SOURCE_NAMES = list(SOURCES)
