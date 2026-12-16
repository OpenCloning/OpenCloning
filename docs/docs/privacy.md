---
description: What data the public OpenCloning instance (app.opencloning.org) and its documentation site process, who else receives it, and how long it is kept.
---

# Privacy policy

*Last updated: 16 December 2026*

This policy covers the public OpenCloning instance that we run:

- the web application at [app.opencloning.org](https://app.opencloning.org/),
- its backend, `api.opencloning.org`, and annotation service,
- the MCP server for AI assistants, `mcp.opencloning.org`,
- this documentation site, `docs.opencloning.org`.

It does not cover instances of OpenCloning that other people or institutions run on their own servers (see [Running your own instance](./running_your_own_instance.md)): their operator is responsible for them.

In short: you don't need an account, we don't use cookies, and we don't keep your sequences or cloning strategies, except for a short time when you use the MCP server. Our server logs contain IP addresses, which we keep for up to a year for security and usage statistics.

### Contact

For any question about this policy, or to exercise your rights, write to [{{ config.extra.support_email }}](mailto:{{ config.extra.support_email }}).

### Your sequences and cloning strategies

- **In your browser**: the cloning strategy you are working on (sequences, primers, sequencing files) is kept in the memory of the browser tab, and is gone when you close or reload it, unless you save it to a file. OpenCloning does not use cookies. It uses your browser's local storage to remember your preferences and what you have already seen, for example that you have dismissed the hint about the guided tours. These values stay in your browser and are never sent to us. You can delete them by clearing the site data of OpenCloning in your browser.
- **On our backend**: each step you run (importing a file, a PCR, an assembly...) sends the sequences it needs to our backend, which computes the result and sends it back. It does not store your sequences, files or strategies.
- **Sequence annotation**: when you use the annotation tool, the sequence is sent to our annotation service (based on [pLannotate](https://github.com/mmcguffi/pLannotate)), which returns the features it finds and does not store the sequence.

### What our servers log

Our servers keep a log of the requests they receive: the time, the address requested, whether the request succeeded, your browser's user agent, and your IP address. The logs don't contain the sequences or files you send.

We use the logs for two things:

- **Security**: to detect abusive traffic, such as bots that overload the service, and block the IP addresses it comes from. Blocked addresses are kept, with the date and the reason, for as long as the block is in place.
- **Usage statistics**: to count how much each feature of the service is used. The statistics we keep are totals, without IP addresses.

The logs are kept on our servers for up to one year, and then deleted.

### Importing from external databases

When you import a sequence from a repository or search a genome, your request is sent to the service that holds the data. That service receives the ID or the search terms, and handles them under its own privacy policy.

- **Sent from our backend**, so the service sees our server, not you: NCBI (GenBank, genomes), Addgene, SnapGene, Benchling, the SEVA collection, Euroscarf, WeKwikGene (hosted in China), the Bähler lab at UCL, GoldenBraid, and the collections that we host ourselves.
- **Sent directly from your browser**, so the service sees your IP address: NCBI's search services (when you search for a species or a gene), and `assets.opencloning.org`, where we host the indexes of plasmid collections, the templates and the examples.

### The MCP server for AI assistants

If you connect an AI assistant (such as Claude) to the OpenCloning MCP server, the strategies that the assistant builds are stored on our server, under a random identifier that only that conversation knows. The files you upload with the upload link that the assistant gives you are added to that strategy. A strategy is deleted 30 minutes after it was last used.

What you write to the assistant, and the results it receives from us, also pass through the company that provides the assistant, under its own privacy policy.

### Web analytics

The web application and this documentation site use [Umami](https://umami.is), a privacy-friendly analytics service, to count visits and see which features are used. Umami does not use cookies and does not store your IP address. It records the page visited, the referring site, your browser, operating system, device type and country. In the application, it also records which kinds of steps are run (e.g. "PCR", "Gibson assembly"), which repository sequences are imported from, and which steps of the guided tours are shown. It never receives your sequences, file names or the IDs you import.

The analytics are stored by Umami Cloud in the European Union (Frankfurt, Germany), under [Umami's privacy policy](https://umami.is/privacy) and its [data processing agreement](https://umami.is/dpa). Since they don't identify you, we keep them indefinitely.

### Videos in the documentation

Some pages of this documentation embed videos from YouTube, in its privacy-enhanced mode. YouTube receives your IP address when the page loads, and sets cookies only if you play a video, under [Google's privacy policy](https://policies.google.com/privacy).

### Hosting

Our servers run on [DigitalOcean](https://www.digitalocean.com/legal/privacy-policy), the web application is hosted by [Netlify](https://www.netlify.com/privacy/), and this documentation site by [GitHub Pages](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). Like any web server, they receive your IP address and browser details when you load a page, and handle them under their own privacy policies.

These providers are based in the United States, so your data may be transferred outside the UK and the European Union.

### Links to other services

The newsletter, the GitHub repository, the demo videos and the feedback links take you to other services (Mailchimp, GitHub, YouTube, email), which have their own privacy policies. Nothing is sent to them unless you follow the link.

### Legal basis, sharing and your rights

We process the data above to run the service, keep it working and secure, and understand how it is used, which is our legitimate interest. We don't sell data, use it for advertising, or share it with anyone other than the services described on this page.

You have the right to access, correct or delete your data, to restrict how it is used, and to object to it being processed.

We don't keep your sequences or strategies, and the analytics don't identify you. The server logs contain IP addresses: to ask about your entries, or have them deleted, write to the address above with your IP address and the dates you used the service, so we can find them. For any other question or request about your data, write to the same address. If you are in the EU or the UK, you can also complain to your data protection authority.

### Changes to this policy

We will update this page when what we collect, or who we share it with, changes, and change the date at the top. The history of the page is in the [GitHub repository]({{ config.repo_url }}/commits/master/docs/docs/privacy.md).
